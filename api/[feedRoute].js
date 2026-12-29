import {providerFlags} from '../server/feed/providers.js'
import {endpoint} from '../server/feed/handler.js'
import {maintenance} from '../server/feed/maintenance.js'

export default function handle(req,res){
  const route=new URL(req.url,'https://localhost').pathname.split('/').pop()
  if(route==='feed-providers')return providerFlags(req,res)
  if(route==='feed-jobs')return maintenance(req,res)
  if(!['feed','feed-controls','feed-events','feed-reports'].includes(route))return res.status(404).end()
  return endpoint(route)(req,res)
}
