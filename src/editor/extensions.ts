import {Extension} from '@tiptap/core'
import {Plugin} from '@tiptap/pm/state'
import {Decoration,DecorationSet} from '@tiptap/pm/view'
import StarterKit from '@tiptap/starter-kit'
import {Markdown} from '@tiptap/markdown'
import {TaskList,TaskItem} from '@tiptap/extension-list'
import {TableKit} from '@tiptap/extension-table'
import {Placeholder} from '@tiptap/extension-placeholder'
import {linkPattern} from '../core/model'

const WikiLinks=Extension.create({
  name:'wikiLinks',
  addProseMirrorPlugins(){
    return [new Plugin({
      props:{
        decorations(state){
          const marks:Decoration[]=[]
          state.doc.descendants((node,pos,parent)=>{
            if(!node.isText||!node.text||parent?.type.spec.code||node.marks.some(m=>m.type.spec.code))return
            for(const match of node.text.matchAll(linkPattern)){
              const start=pos+match.index
              marks.push(Decoration.inline(start,start+match[0].length,{class:'wiki-link','data-note':match[1],role:'link',title:'Open '+match[1]}))
            }
          })
          return DecorationSet.create(state.doc,marks)
        }
      }
    })]
  }
})

export function editorExtensions(){
  return [StarterKit.configure({
      link:{autolink:true, openOnClick:false, defaultProtocol:'https',enableClickSelection:true},
      underline:false, trailingNode:false,dropcursor:{color:'var(--accent)',width:2},
    }),
    WikiLinks,TaskList,TaskItem.configure({nested:true,a11y:{checkboxLabel:n=>'Toggle '+(n.textContent||'task')}}),
    TableKit.configure({table:{resizable:false}}),
    Markdown.configure({indentation:{style:'space',size:2}}),
    Placeholder.configure({placeholder:({node})=>node.type.name==='heading'?'Heading':"Write something, or type ‘/’ for blocks…",showOnlyCurrent:true,includeChildren:true}),
  ]
}
export function unpack(text:string){
  const eol=text.includes('\r\n')?'\r\n':'\n'
  const prefix=text.match(/^\uFEFF?(?:---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)(?:\r?\n|$))?/)?.[0]??''
  const content=text.slice(prefix.length).replaceAll('\r\n','\n')
  return {
    prefix,content,
    serialize(markdown:string){
      const md=markdown.replace(/\\\[\\\[([^\n]+?)\\\]\\\]/g,'[[$1]]')
      return prefix+md.replaceAll('\n',eol)+(content.endsWith('\n')&&md&&!md.endsWith('\n')?eol:'')
    }
  }
}

export function sourceRecommended(text:string){
  // Preserve constructs with no faithful rich-text equivalent instead of silently flattening them.
  return /(?:^|\n)(?: {4}\S|\[\^[^\]]+\]:|\[[^\]]+\]:\s|%%|>\s*\[!|{{|:::|\$\$)|!\[[^\]]*\]\(|!\[\[|<\/?[a-zA-Z][^>]*>/.test(text)
}
