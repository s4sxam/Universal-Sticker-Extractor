import {readFile,mkdir,open,rename,unlink} from 'node:fs/promises'
import {ingest} from '../server/feed/jobs.js'

const sources=process.argv.slice(2)
if(!sources.length||sources.some(x=>!['freesound','imgflip','memegen','wikimedia'].includes(x)))throw Error('Select freesound, imgflip, memegen or wikimedia.')
const folder=new URL('../.feed-review/',import.meta.url)
await mkdir(folder,{recursive:true})
for(const name of new Set(sources)){
  const file=new URL(name+'.json',folder)
  const lease=new URL(name+'.lock',folder)
  const temp=new URL(name+'.next',folder)
  const lock=await open(lease,'wx')
  try{
    const state=JSON.parse(await readFile(file,'utf8').catch(e=>{if(e.code==='ENOENT')return '{}';throw e}))
    const result=await ingest(name,state)
    if(result.state!==state){
      const writer=await open(temp,'w')
      try{await writer.writeFile(JSON.stringify(result.state,null,2));await writer.sync()}finally{await writer.close()}
      await rename(temp,file)
    }
    console.log(name,result.status,result.state.candidates?.length||0,'waiting for review')
    if(['missing_key','retry'].includes(result.status))process.exitCode=1
  }finally{await lock.close();await unlink(lease)}
}
