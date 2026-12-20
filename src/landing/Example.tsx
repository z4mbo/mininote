import {useState} from 'react'
import {Notebook} from '../core/store'
import Workspace from '../workspace/Workspace'

export default function Example(){
  const [book]=useState(()=>Notebook.preview())
  return <Workspace book={book}/>
}
