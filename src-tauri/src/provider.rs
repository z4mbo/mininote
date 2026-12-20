use reqwest::{redirect::Policy, Client};
use serde::Serialize;
use std::{collections::HashMap, time::Duration};

const ENDPOINTS: [&str; 9] = [
    "https://api.openai.com/v1/responses",
    "https://api.anthropic.com/v1/messages",
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    "https://api.x.ai/v1/responses",
    "https://api.moonshot.ai/v1/chat/completions",
    "https://api.deepseek.com/chat/completions",
    "https://openrouter.ai/api/v1/chat/completions",
    "https://api.mistral.ai/v1/chat/completions",
    "http://127.0.0.1:11434/v1/chat/completions",
];
const MAX_RESPONSE: usize = 2_097_152;
#[derive(Serialize)]
pub struct Reply {
    status: u16,
    body: String,
}

fn valid(url: &str, headers: &HashMap<String, String>, body: &str) -> bool {
    if !ENDPOINTS.contains(&url) || body.len() > 350_000 || headers.len() > 3 {
        return false;
    }
    if headers.get("Content-Type").map(String::as_str) != Some("application/json") {
        return false;
    }
    let permitted: &[&str] = match url {
        "https://api.anthropic.com/v1/messages" => {
            &["Content-Type", "anthropic-version", "x-api-key"]
        }
        "http://127.0.0.1:11434/v1/chat/completions" => &["Content-Type"],
        _ => &["Content-Type", "Authorization"],
    };
    headers.len() == permitted.len()
        && headers.iter().all(|(name, value)| {
            permitted.contains(&name.as_str())
                && value.len() <= 4096
                && !value.is_empty()
                && !value.chars().any(char::is_control)
        })
}
#[tauri::command]
pub async fn ask_provider(
    url: String,
    headers: HashMap<String, String>,
    body: String,
) -> Result<Reply, String> {
    if !valid(&url, &headers, &body) {
        return Err("Unsupported AI request. Check the connection settings.".into());
    }
    let client = Client::builder()
        .no_proxy()
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(12))
        .timeout(Duration::from_secs(115))
        .build()
        .map_err(|_| "Could not initialize the AI connection.")?;
    let mut request = client.post(url);
    for (name, value) in headers {
        request = request.header(name, value)
    }
    let mut response = request
        .body(body)
        .send()
        .await
        .map_err(|_| "Could not reach this provider. Check your connection.")?;
    let status = response.status().as_u16();
    if !response.status().is_success() {
        return Ok(Reply {
            status,
            body: String::new(),
        });
    }
    let mut content = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "The reply was interrupted.")?
    {
        if content.len() + chunk.len() > MAX_RESPONSE {
            return Err("The provider reply was too large.".into());
        }
        content.extend_from_slice(&chunk);
    }
    Ok(Reply {
        status,
        body: String::from_utf8(content)
            .map_err(|_| "The provider returned an unsupported format.")?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restrict_transport() {
        let mut head = HashMap::from([("Content-Type".to_owned(), "application/json".to_owned())]);
        assert!(valid(ENDPOINTS[8], &head, "{}"));
        head.insert("Authorization".into(), "Bearer sample".into());
        assert!(!valid(ENDPOINTS[8], &head, "{}"));
        assert!(!valid("https://example.com/v1/responses", &head, "{}"));
        assert!(!valid(
            "https://api.openai.com/v1/responses?url=other",
            &head,
            "{}"
        ));
        assert!(valid(ENDPOINTS[0], &head, "{}"));
        head.insert("Authorization".into(), "not\nallowed".into());
        assert!(!valid(ENDPOINTS[0], &head, "{}"));
    }
}
