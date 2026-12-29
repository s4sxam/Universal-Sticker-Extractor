// Optional build-time renderer for Pocket Reactions. The finished assets ship with the source.
// Requires Playwright, a Chromium executable, Nirmala UI and an FFmpeg build with libx264.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import { originals } from '../server/library/original.js'
const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({executablePath:process.env.CHROMIUM,headless:true})
const page = await browser.newPage()
const dir = 'server/library/pack/'
fs.mkdirSync(dir,{recursive:true})
await page.evaluate(()=>{
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const ink='#171427', snow='#fff9e9'
  const palettes=[['#ffc73c','#fb653c'],['#bfa5fe','#f85d9b'],['#8ce5cb','#16b3ba'],['#ffa3c2','#ff5659'],['#98d5ff','#7960ff'],['#b9e953','#36b997']]
  const pi=Math.PI
  function oval(x,y,w,h,c,line=0) {
    ctx.beginPath();ctx.ellipse(x,y,w,h,0,0,2*pi)
    ctx.fillStyle=c;ctx.fill()
    if(line){ctx.lineWidth=line;ctx.strokeStyle=ink;ctx.stroke()}
  }
  function curve(x,y,cx,cy,xx,yy,width=7){
    ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(cx,cy,xx,yy)
    ctx.lineWidth=width;ctx.strokeStyle=ink;ctx.stroke()
  }
  function caption(value,y,color,size){
    ctx.fillStyle=color
    do {ctx.font='bold '+size--+'px "Nirmala UI", Arial'} while(ctx.measureText(value).width>540)
    ctx.fillText(value,300,y)
  }
  window.frame=(item,index,n)=>{
    const video=item.mediaType==='video', h=video?900:600, t=n/10, m=index%8
    const [a,b]=item.title.split(' / '), [bg,accent]=palettes[index%palettes.length]
    canvas.width=600;canvas.height=h;ctx.lineCap='round'
    ctx.fillStyle=bg;ctx.fillRect(0,0,600,h)
    ctx.textAlign='center';ctx.textBaseline='middle'
    const y=h*.46, reveal=!video||n>=12
    ctx.save();ctx.translate(300,y)
    ctx.fillStyle=accent;ctx.globalAlpha=.21
    for(let i=0;i<18;i++){
      ctx.rotate(pi/9);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-40,-525);ctx.lineTo(32,-525);ctx.fill()
    }
    ctx.restore()
    ctx.fillStyle=bg;ctx.fillRect(0,0,600,video?150:98)
    ctx.fillStyle=ink;ctx.fillRect(0,h*.777,600,h*.223)
    caption(a,h*.087,ink,50)
    ctx.save();ctx.translate(300,y)
    const scale=video?1.24:.98
    ctx.scale(scale,scale)
    oval(0,147,134,15,ink)
    const bounce=Math.max(0,Math.sin((t-1.2)*7))*Math.exp(-2*Math.max(0,t-1.2))
    ctx.translate(0,video?(reveal?-bounce*70:Math.sin(5*t)*6):0)
    ctx.rotate((m%2?1:-1)*(.08+(video?.06*Math.sin(7*t):0)))
    ctx.fillStyle=snow;ctx.strokeStyle=ink;ctx.lineWidth=10;ctx.lineJoin='round'
    ctx.beginPath();ctx.moveTo(-125,-41);ctx.lineTo(-126,-143);ctx.quadraticCurveTo(-124,-163,-55,-96)
    ctx.quadraticCurveTo(0,-112,60,-94);ctx.quadraticCurveTo(135,-170,134,-128)
    ctx.lineTo(128,-46);ctx.bezierCurveTo(208,81,115,139,0,139)
    ctx.bezierCurveTo(-122,139,-191,81,-125,-41);ctx.closePath();ctx.fill();ctx.stroke()
    oval(-94,48,27,14,'#ff9d94');oval(94,48,27,14,'#ff9d94')
    for(const side of [-1,1]) {
      const x=side*58
      if(reveal && [2,5].includes(m))curve(x-24,4,x,-38,x+24,4,10)
      else if((n===6||n===27)&&video) curve(x-20,0,x,6,x+20,0,8)
      else {
        oval(x,0,26,34,'white',5);oval(x+(reveal?5:-7),reveal?0:6,reveal&&m===0?6:14,reveal&&m===0?9:20,ink)
        oval(x+1,-7,4,5,snow)
        if(reveal&&m===7)oval(x,55,9,24,'#61bef8')
      }
      if(reveal&&m%3===1)curve(x-18,-54-side*7,x,-53,x+18,-54+side*7,7)
      curve(side*120,38,side*140,31,side*176,25,5)
      curve(side*122,54,side*150,55,side*173,64,5)
    }
    if(reveal&&[0,4,2].includes(m)){
      oval(0,66,34,m===2?24:42,ink);oval(0,83,21,10,accent)
    }else curve(-24,60,0,reveal?(m%2?26:97):67,24,60)
    for(const side of [-1,1]){
      const x=side*121
      oval(x,reveal&&m===3?0:105,38,35,snow,8)
      if(!reveal) continue
      ctx.save();ctx.translate(side*177,-92+side*25)
      ctx.rotate(video?t*1.1:0)
      ctx.fillStyle=accent;ctx.beginPath()
      for(let i=0;i<8;i++){const q=i%2?11:37;ctx.lineTo(Math.cos(i*pi/4)*q,Math.sin(i*pi/4)*q)}
      ctx.closePath();ctx.fill();ctx.lineWidth=5;ctx.stroke();ctx.restore()
    }
    ctx.restore()
    caption(reveal?b:'•  •  •',h*.88,snow,54)
    return canvas.toDataURL('image/png').split(',')[1]
  }
})
try {
  const visuals = originals.filter(o=>o.mediaType!=='audio')
  for (const [i,item] of visuals.entries()) {
    const path=dir+item.id
    if(fs.existsSync(path+'.png') && (item.mediaType==='image'||fs.existsSync(path+'.mp4'))) continue
    const frame = async n=>Buffer.from(await page.evaluate(args=>window.frame(...args),[item,Math.floor(i/2)+(i%2)*3,n]),'base64')
    fs.writeFileSync(path+'.png',await frame(18))
    if(item.mediaType!=='video') continue
    const encoder=spawn(process.env.FFMPEG || 'ffmpeg',['-loglevel','error','-y','-f','image2pipe','-vcodec','png','-r','10','-i','-','-pix_fmt','yuv420p','-c:v','libx264','-threads','3','-preset','veryfast','-crf','21','-movflags','+faststart',path+'.mp4'],{windowsHide:true,stdio:['pipe','ignore','inherit']})
    const finished=once(encoder,'close')
    for(let n=0;n<32;n++) if(!encoder.stdin.write(await frame(n))) await once(encoder.stdin,'drain')
    encoder.stdin.end()
    if((await finished)[0])throw Error('Encoding failed')
    console.log(item.id)
  }
} finally {await browser.close()}
