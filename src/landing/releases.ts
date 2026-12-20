export type Build={name:string;detail:string;file:string;sha256:string;size:number;os:'macOS'|'Windows'|'Linux'}
export type Release={version:string;builds:Build[]}
export type ServiceInfo={billing:'off'|'test'|'live';mode:'self'|'cloud'|'local';price?:string;name?:string}
export const platform=/Windows/.test(navigator.userAgent)?'Windows':/Macintosh/.test(navigator.userAgent)?'macOS':/Linux/.test(navigator.userAgent)&&!/Android/.test(navigator.userAgent)?'Linux':null
export async function releases():Promise<Release|undefined>{
  try{
    const response=await fetch('/downloads/release.json',{cache:'no-cache'})
    if(!response.ok)return
    const release:Release=await response.json()
    if(release.builds.some(b=>!/^[\w.-]+$/.test(b.file)))return
    return release
  }catch{return}
}
export async function service():Promise<ServiceInfo>{
  try{
    const response=await fetch('/api/info')
    if(response.ok&&response.headers.get('Content-Type')?.includes('application/json'))return await response.json()
  }catch{/* Offline local mode */}
  return {billing:'off',mode:'local'}
}
