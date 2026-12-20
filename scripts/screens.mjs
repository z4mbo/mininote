import { preview } from 'vite'
import { chromium, webkit } from '@playwright/test'
import { mkdir } from 'node:fs/promises'

const external = process.env.MININOTE_PREVIEW
const host = external ? null : await preview({preview:{host:'127.0.0.1',port:4388,strictPort:false}, logLevel:'error'})
const base=external??host.resolvedUrls.local[0]
const browser=await (process.env.WEBKIT?webkit:chromium).launch()
await mkdir('artifacts/screens',{recursive:true})
const scenes={
  home:[1440,920,'/'],
  small:[1280,800,'/'],
  phone:[390,844,'/'],
  tablet:[820,1030,'/'],
  app:[1440,900,'/app'],
  mobile:[390,844,'/app'],
  dark:[1260,820,'/app'],
  features:[1320,940,'/#features'],
  full:[1320,940,'/'],
}
try{
for(const name of (process.argv.length>2?process.argv.slice(2):Object.keys(scenes))){
  const [width,height,path]=scenes[name]
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',colorScheme:name==='dark'?'dark':'light'})
  page.on('pageerror',e=>console.error(name,e.message))
  page.on('console',m=>{if(['warning','error'].includes(m.type()))console.log(name,m.text().slice(0,240))})
  await page.goto(new URL(path,base).href)
  await page.locator('.prose').waitFor({timeout:8000})
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(img=>img.decode().catch(()=>{})))})
  if(name==='full')await page.evaluate(()=>document.querySelectorAll('.reveal').forEach(el=>el.classList.add('visible')))
  await page.waitForTimeout(140)
  await page.screenshot({path:'artifacts/screens/'+name+'.png',fullPage:name==='full',animations:'disabled'})
  console.log(name,await page.evaluate(()=>({xOverflow:document.body.scrollWidth-innerWidth,body:document.querySelector('.prose')?.textContent?.slice(0,28),top:document.querySelector('.note-title')?.getBoundingClientRect().top})))
  await page.close()
}
}finally{
  await browser.close()
  if(host)await host.close()
}
