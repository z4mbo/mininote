import {useCallback,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore,type CSSProperties,type ChangeEvent} from 'react'
import type {Editor} from '@tiptap/core'
import {ArrowLeft,ArrowRight,ArrowUpRight,BookOpen,Check,ChevronRight,Cloud,CodeXml,Copy,Download,Ellipsis,FileText,FolderInput,FolderOpen,History,ImagePlus,ListTree,Maximize2,Minimize2,PanelLeft,Plus,RefreshCw,Search,Settings2,SquarePen,Star,Trash2,X} from 'lucide-react'
import {Blocks} from '../editor/Blocks'
import {sourceRecommended} from '../editor/extensions'
import {desktop} from '../core/disk'
import {linksIn,resolveNote,wordsIn,type Note} from '../core/model'
import {message,Notebook} from '../core/store'
import {dirname,title} from '../core/paths'
import {exportNote,exportVault} from '../core/transfer'
import {Action,Dialog,IconButton,Mark,Popover,mod,usePreference} from '../ui'
import {Sidebar} from './Sidebar'
import {Panels} from './Panels'
import {defaults,type Preferences,type Panel} from './types'
import './workspace.css'

function Source({note,edit,spellcheck}:{note:Note;edit:(text:string)=>void;spellcheck:boolean}){
  const area=useRef<HTMLTextAreaElement>(null)
  function resize(){
    const a=area.current!
    a.style.height='auto'
    a.style.height=a.scrollHeight+'px'
  }
  useLayoutEffect(()=>{resize();window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[])
  return <textarea className="source" ref={area} aria-label="Markdown source" defaultValue={note.text}
    onChange={(e:ChangeEvent<HTMLTextAreaElement>)=>{resize();edit(e.target.value)}} placeholder="Write Markdown…" spellCheck={spellcheck}/>
}

function Outline({note,notes,open,close,wrapper}:{note:Note;notes:Note[];open:(id:string)=>void;close:()=>void;wrapper:React.RefObject<HTMLDivElement|null>}){
  const headings=[...note.text.matchAll(/^(#{1,6})\s+(.+)$/gm)]
  const incoming=notes.filter(n=>!n.trashed&&n.id!==note.id&&linksIn(n.text).some(value=>resolveNote(notes,value)?.id===note.id))
  function jump(i:number){
    const container=wrapper.current!
    const section=container.querySelectorAll('.prose :is(h1,h2,h3,h4,h5,h6)')[i]
    const source=container.querySelector('textarea')
    if(section)section.scrollIntoView({block:'start',behavior:'smooth'})
    else if(source){source.focus();source.setSelectionRange(headings[i].index,headings[i].index+headings[i][0].length)}
    if(container.offsetWidth<520)close()
  }
  return <aside className="outline" aria-label="Note outline"><div className="outline-heading">Outline<IconButton icon={X} label="Close outline" onClick={close}/></div>
    {!headings.length&&<p>No headings yet</p>}
    {headings.map((h,i)=><button key={i} style={{paddingLeft:8+Math.max(0,h[1].length-2)*12}} onClick={()=>jump(i)}>{h[2].replace(/[*_]/g,'')}</button>)}
    <div className="outline-heading">Backlinks <span>{incoming.length}</span></div>
    {!incoming.length&&<p>Link here from another note with [[{title(note.path)}]].</p>}
    {incoming.map(n=><button key={n.id} onClick={()=>open(n.id)}><FileText size={14}/>{title(n.path)}</button>)}
  </aside>
}

export default function Workspace({book}:{book:Notebook}){
  const state=useSyncExternalStore(book.subscribe,book.state)
  const {vault,notes,active,rev,busy,error,warning,isDetached}=state
  const demo=book.demo
  const note=notes.find(n=>n.id===active&&!n.trashed)
  const [sidebar,setSidebar]=useState(true)
  const [drawer,setDrawer]=useState(false)
  const [outline,setOutline]=useState(false)
  const [focus,setFocus]=useState(false)
  const [menu,setMenu]=useState(false)
  const [folder,setFolder]=useState('')
  const [panel,setPanel]=useState<Panel|null>(null)
  const [toast,setToast]=useState('')
  const [sourceOverride,setSourceOverride]=useState<{id:string;enabled:boolean}|null>(null)
  const [stored,savePrefs]=usePreference<Preferences>(demo?'demoPreferences':'preferences',defaults)
  const prefs={...defaults,...stored}
  const [back,setBack]=useState<string[]>([])
  const [forward,setForward]=useState<string[]>([])
  const root=useRef<HTMLDivElement>(null)
  const paper=useRef<HTMLDivElement>(null)
  const headline=useRef<HTMLTextAreaElement>(null)
  const editor=useRef<Editor|null>(null)
  const toastTimer=useRef<ReturnType<typeof setTimeout>>(undefined)
  const autoFocus=useRef<string|null>(null)
  const [initialSource,setInitialSource]=useState(()=>({id:note?.id,enabled:note?sourceRecommended(note.text):false}))
  const source=note&&sourceOverride?.id===note.id?sourceOverride.enabled:initialSource.enabled

  const ready=useCallback((ed:Editor|null)=>{editor.current=ed},[])
  function toggleSource(){
    if(!note)return
    if(source&&sourceRecommended(note.text)){show('sourceWarning');return}
    switchSource()
  }
  function switchSource(){if(note)setSourceOverride({id:note.id,enabled:!source});setMenu(false)}
  function show(next:Panel|null){setMenu(false);setPanel(next)}
  function update(patch:Partial<Preferences>){savePrefs({...prefs,...patch})}
  function notify(text:string){
    clearTimeout(toastTimer.current);setToast(text)
    toastTimer.current=setTimeout(()=>setToast(''),2800)
  }
  function safe(action:()=>unknown){
    try{void Promise.resolve(action()).catch(e=>{if(e?.name!=='AbortError')notify(message(e))})}
    catch(e){notify(message(e))}
  }
  function navigate(){
    const id=book.state().active
    if(active&&id!==active){setBack(old=>[...old.slice(-48),active]);setForward([])}
    show(null);setDrawer(false)
  }
  function open(id:string){book.select(id);navigate()}
  function create(path=folder){
    safe(()=>{autoFocus.current=book.create(path);navigate()})
  }
  function today(){
    const now=new Date()
    const date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-')
    const existing=notes.find(n=>n.path==='Journal/'+date+'.md'&&!n.trashed)
    if(existing)open(existing.id)
    else safe(()=>open(book.create('Journal',date)))
  }
  function moveHistory(previous:boolean){
    const stack=previous?back:forward
    const id=stack.findLast(i=>notes.some(n=>n.id===i&&!n.trashed))
    if(!id)return
    if(previous){setBack(stack.slice(0,stack.lastIndexOf(id)));if(active)setForward(f=>[...f,active])}
    else {setForward(stack.slice(0,stack.lastIndexOf(id)));if(active)setBack(b=>[...b,active])}
    book.select(id)
  }
  function resizeTitle(){
    const el=headline.current
    if(!el)return
    el.style.height='0px'
    el.style.height=el.scrollHeight+'px'
  }

  useEffect(()=>{
    if(demo&&prefs.theme==='system')return
    const query=matchMedia('(prefers-color-scheme: dark)')
    const update=()=>{document.documentElement.dataset.theme=prefs.theme==='system'?(query.matches?'dark':'light'):prefs.theme}
    update();query.addEventListener('change',update)
    return()=>{query.removeEventListener('change',update);if(demo)delete document.documentElement.dataset.theme}
  },[prefs.theme,demo])
  useLayoutEffect(()=>{
    if(initialSource.id!==note?.id)setInitialSource({id:note?.id,enabled:note?sourceRecommended(note.text):false})
    if(headline.current&&note){
      headline.current.value=title(note.path);resizeTitle()
      if(autoFocus.current===note.id){headline.current.focus({preventScroll:true});headline.current.select();autoFocus.current=null}
    }
    if(!demo)document.title=note?title(note.path)+' — Mininote':'Mininote'
    setFolder(note?dirname(note.path):'')
  },[note?.path,note?.id,initialSource.id,demo])
  useLayoutEffect(()=>{
    paper.current?.scrollTo({top:0,behavior:'instant'})
    setMenu(false)
    setSourceOverride(prev=>prev?.id===active?prev:null)
  },[active])
  useEffect(()=>{
    setBack([]);setForward([]);setDrawer(false)
  },[vault.id])
  useLayoutEffect(()=>{
    if(!headline.current)return
    const observer=new ResizeObserver(()=>resizeTitle())
    observer.observe(headline.current.parentElement!)
    void document.fonts.ready.then(resizeTitle)
    return()=>observer.disconnect()
  },[active,prefs.font])
  useEffect(()=>{paper.current?.querySelector('.prose')?.setAttribute('spellcheck',String(prefs.spellcheck))},[active,prefs.spellcheck,source])
  useEffect(()=>{
    if(demo)return
    const hide=()=>{if(document.visibilityState==='hidden')void book.flush()}
    const focusWindow=()=>{if(book.state().vault.kind!=='browser'&&!book.state().isDetached)void book.refresh()}
    const pagehide=()=>{void book.flush()}
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('focus',focusWindow)
    window.addEventListener('pagehide',pagehide)
    let unlisten:(()=>void)|undefined
    if(desktop)void import('@tauri-apps/api/window').then(async({getCurrentWindow})=>{
      const win=getCurrentWindow()
      unlisten=await win.onCloseRequested(async e=>{
        e.preventDefault()
        await book.flush()
        if(!book.state().error)await win.destroy()
      })
    })
    return()=>{document.removeEventListener('visibilitychange',hide);window.removeEventListener('focus',focusWindow);window.removeEventListener('pagehide',pagehide);unlisten?.()}
  },[book,demo])
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(demo&&!root.current?.contains(document.activeElement))return
      if(e.defaultPrevented||e.isComposing)return
      if(e.key==='Escape'){
        if(!panel){setMenu(false);setFocus(false);setDrawer(false)}
        return
      }
      if(panel||!(e.ctrlKey||e.metaKey))return
      const k=e.key.toLowerCase()
      if(k==='k'||k==='p')show('search')
      else if(k==='s')void book.flush().then(()=>{if(!book.state().error)notify(demo?'Sample notebook':book.state().isDetached?'Saved to device cache':'Saved')})
      else if(k==='\\')toggleSidebar()
      else if(k==='m'&&e.shiftKey)create()
      else if(k==='e'&&e.shiftKey)toggleSource()
      else if(k==='f'&&e.shiftKey)setFocus(!focus)
      else if(k===',')show('settings')
      else return
      e.preventDefault()
    }
    document.addEventListener('keydown',key)
    return()=>document.removeEventListener('keydown',key)
  })
  function toggleSidebar(){
    if((root.current?.offsetWidth??0)<=760)setDrawer(!drawer)
    else {setSidebar(!sidebar);setDrawer(false)}
  }
  function rename(){
    const input=headline.current
    if(!note||!input)return
    try{book.rename(note,input.value);input.value=title(book.state().notes.find(n=>n.id===note.id)!.path)}
    catch(e){notify(message(e));input.value=title(note.path)}
    resizeTitle()
  }
  const actions={book,show,open,create,notify,safe}
  const style={'--editor-size':prefs.size+'px','--editor-font':prefs.font==='serif'?'"Lora Variable",Georgia,serif':prefs.font==='mono'?'var(--mono)':'var(--sans)'} as CSSProperties
  const count=wordsIn(note?.text??'')
  const goToBody=()=>{if(source)paper.current?.querySelector<HTMLTextAreaElement>('textarea.source')?.focus();else editor.current?.commands.focus('start')}
  return <div ref={root} className={'workspace '+(demo?'demo ':'')+(sidebar?'with-sidebar ':'')+(drawer?'drawer ':'')+(focus?'focus-mode ':'')+(prefs.wide?'wide ':'')} style={style}>
    {drawer&&<button className="scrim" onClick={()=>setDrawer(false)} aria-label="Close sidebar"/>}
    <Sidebar key={vault.id} {...actions} state={state} folder={folder} setFolder={setFolder} collapse={toggleSidebar} today={today} syncLabel={demo?'Try Mininote':'Set up sync'}/>
    <div className="work-area">
      <header className="work-top">
        <IconButton icon={PanelLeft} label="Show sidebar" className="open-sidebar" onClick={toggleSidebar}/>
        <div className="history-buttons">
          <IconButton icon={ArrowLeft} label="Go back" size={16} disabled={!back.length} onClick={()=>moveHistory(true)}/>
          <IconButton icon={ArrowRight} label="Go forward" size={16} disabled={!forward.length} onClick={()=>moveHistory(false)}/>
        </div>
        <div className="breadcrumb">
          {note&&dirname(note.path)&&<><button onClick={()=>show('move')}>{dirname(note.path).split('/').join(' / ')}</button><ChevronRight size={13}/></>}
          <span>{note?title(note.path):vault.name}</span>
        </div>
        {note&&<>
          <IconButton className="top-search" icon={Search} label="Find a note" onClick={()=>show('search')}/>
          <IconButton className="outline-toggle" icon={ListTree} label="Outline and backlinks" active={outline} onClick={()=>setOutline(!outline)}/>
          <IconButton className={note.favorite?'starred':''} icon={Star} label={note.favorite?'Remove favorite':'Add favorite'} onClick={()=>book.favorite(note)}/>
          <div className="menu-anchor">
            <IconButton icon={Ellipsis} size={19} label="Note options" active={menu} onClick={()=>setMenu(!menu)}/>
            {menu&&<Popover className="note-menu" close={()=>setMenu(false)}>
              <Action icon={source?BookOpen:CodeXml} shortcut={mod+'⇧E'} onClick={toggleSource}>{source?'Edit as blocks':'Markdown source'}</Action>
              <Action icon={Maximize2} onClick={()=>{setFocus(true);setMenu(false)}}>Focus mode</Action>
              <Action icon={ListTree} onClick={()=>{setOutline(!outline);setMenu(false)}}>Outline and backlinks</Action>
              <Action icon={ImagePlus} onClick={()=>show('cover')}>{note.cover?'Change cover':'Add cover'}</Action>
              <hr/>
              <Action icon={FolderInput} onClick={()=>show('move')}>Move to…</Action>
              <Action icon={Copy} onClick={()=>{safe(()=>open(book.duplicate(note)));setMenu(false)}}>Duplicate</Action>
              <Action icon={History} onClick={()=>show(demo?'demo':'history')}>Version history</Action>
              <Action icon={Download} onClick={()=>{safe(()=>exportNote(note));setMenu(false)}}>Export Markdown</Action>
              <Action icon={Settings2} onClick={()=>show('settings')}>Settings</Action>
              <hr/>
              <Action icon={Trash2} className="danger" onClick={()=>{book.trash(note);setMenu(false);notify('Moved to trash')}}>Move to trash</Action>
            </Popover>}
          </div>
        </>}
        <IconButton className="top-new" icon={Plus} label="Create note" onClick={()=>create()}/>
      </header>
      {focus&&<IconButton icon={Minimize2} label="Exit focus mode" className="exit-focus" onClick={()=>setFocus(false)}/>}
      {(error||isDetached||warning)&&<div className="notice" role="status"><span>{error||(isDetached?'Folder disconnected. Edits are saved in the local cache.':warning)}</span>
        {(isDetached||error)&&<button onClick={()=>safe(()=>isDetached?book.reconnect():vault.kind==='browser'?exportVault(notes,vault.name):book.refresh())}>{isDetached?'Reconnect':vault.kind==='browser'?'Export ZIP':'Refresh'}</button>}
        {warning&&!error&&!isDetached&&<IconButton icon={X} label="Dismiss" onClick={()=>book.warn()}/>}
      </div>}
      <div className="document-shell">
        <div className="document-scroll" ref={paper}>
          {note?<article className={'paper '+(note.cover?'has-cover':'')} key={note.id}>
            {note.cover&&<button className="note-cover" onClick={()=>show('cover')} aria-label="Choose a cover"><img src={'/'+(note.cover==='ink'?'hero':note.cover)+'.webp'} alt=""/><span><ImagePlus size={14}/>Change cover</span></button>}
            <textarea className="note-title" ref={headline} aria-label="Note title" defaultValue={title(note.path)} rows={1} placeholder="Untitled" maxLength={150}
              onInput={resizeTitle} onBlur={rename} spellCheck={prefs.spellcheck} onKeyDown={e=>{
                if(e.nativeEvent.isComposing)return
                if(e.key==='Enter'||e.key==='ArrowDown'&&e.currentTarget.selectionStart===e.currentTarget.value.length){e.preventDefault();goToBody()}
                if(e.key==='Escape'){e.currentTarget.value=title(note.path);e.currentTarget.blur()}
              }}/>
            {source?<Source key={rev} note={note} edit={text=>book.edit(note.id,text)} spellcheck={prefs.spellcheck}/>:<Blocks key={rev} text={note.text} notes={notes} onEdit={text=>book.edit(note.id,text)}
              onReady={ready} error={e=>notify(message(e))} follow={value=>{book.follow(value);navigate()}}/>}
          </article>:<div className="empty-work">
            <Mark size={52}/><h1>A blank page awaits.</h1><p>Create your first note or open a folder of Markdown files.</p>
            <div><button className="button primary" onClick={()=>create('')}><SquarePen/>New note</button><button className="button" onClick={()=>show(demo?'demo':'vaults')}><FolderOpen/>Your vaults</button></div>
          </div>}
        </div>
        {outline&&note&&!focus&&<Outline key={note.id} note={note} notes={notes} open={open} close={()=>setOutline(false)} wrapper={paper}/>}
      </div>
      {note&&<footer className="statusbar">
        <button onClick={()=>show(demo?'demo':'vaults')} title={note.path}>{busy?<RefreshCw size={13} className="spinning"/>:error||isDetached?<Cloud size={13}/>:<Check size={14}/>}
          {busy?'Saving…':error?'Save failed':demo?'Sample notebook':isDetached?'Cached locally':vault.kind==='browser'?desktop?'Saved on device':'Saved in browser':'Saved in folder'}
        </button>
        <span>{count} {count===1?'word':'words'}</span>
        <button className={source?'current':''} onClick={toggleSource}><CodeXml size={14}/>{source?'Blocks':'Markdown'}</button>
      </footer>}
    </div>
    {toast&&<div className="toast" role="status">{toast}</div>}
    {panel==='sync'?<Dialog title="Sync" close={()=>show(null)}><p>Keep this vault local or connect your own server.</p></Dialog>:<Panels key={panel??'none'} {...actions} panel={panel} prefs={prefs} note={note} update={update} switchSource={switchSource}/>}
    {demo&&<a href="/app" className="demo-open" aria-label="Open full app"><ArrowUpRight size={15}/></a>}
  </div>
}
