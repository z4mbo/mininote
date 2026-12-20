import {Component,lazy,Suspense,type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {Mark} from './ui'
import {desktop} from './core/disk'
import './base.css'

const Landing=lazy(()=>import('./landing/Landing'))
const App=lazy(()=>import('./App'))

class Boundary extends Component<{children:ReactNode},{error?:Error}>{
  state:{error?:Error}={}
  static getDerivedStateFromError(error:Error){return {error}}
  render(){
    if(!this.state.error)return this.props.children
    return <main className="boot"><Mark size={50}/><h1>Couldn’t open Mininote</h1><p>{this.state.error.message}</p><button className="button primary" onClick={()=>location.reload()}>Reload</button></main>
  }
}
const isApp=desktop||/^\/app(?:\/|$)/.test(location.pathname)
createRoot(document.getElementById('root')!).render(<Boundary><Suspense fallback={<div className="boot"><Mark size={46}/></div>}>{isApp?<App/>:<Landing/>}</Suspense></Boundary>)
