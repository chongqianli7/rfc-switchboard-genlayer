import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createClient} from 'genlayer-js'
import {chain,client,read,wait,outcome,write} from '../src/chain.js'
import {createAccount,fund} from '../src/test-wallet.js'

const source=fs.readFileSync('contracts/switchboard.py','utf8')
const e={chainId:chain.id,sourceSha256:createHash('sha256').update(source).digest('hex'),transactions:{},state:{}}
const file=process.argv[2]||'evidence/script.json'
if(fs.existsSync(file))throw Error('Evidence already exists; choose another output')
const save=()=>fs.writeFileSync(file,JSON.stringify(e,(_,v)=>typeof v==='bigint'?String(v):v,2)+'\n')
const [owner,reviewer]=[createAccount(),createAccount()]
e.owner=owner.address.toLowerCase()
e.reviewer=reviewer.address.toLowerCase()
const onFinal=[]
async function tx(label,promise,expected='SUCCESS'){
  const hash=await promise
  e.transactions[label]={hash};save();console.log(label,hash)
  onFinal.push(wait(hash).then(r=>{
    Object.assign(e.transactions[label],outcome(r));save()
    return r.statusName==='FINALIZED' && outcome(r).execution===expected
  }).catch(error=>{console.error(error.message);return false}))
  const r=await client.waitForTransactionReceipt({hash,waitUntil:'decided',interval:2200,retries:100,fullTransaction:true})
  assert.equal(outcome(r).execution,expected,JSON.stringify(outcome(r)))
  return r
}
try{
  await Promise.all([fund(owner.address),fund(reviewer.address)])
  for(const a of [owner,reviewer]){
    for(let i=0;await client.getBalance({address:a.address})===0n;i++){
      assert(i<18,'Faucet balance unavailable')
      await new Promise(r=>setTimeout(r,2000))
    }
  }
  const fees=await client.estimateTransactionFees()
  const deployment=await tx('deploy',createClient({chain,account:owner}).deployContract({code:source,args:[],fees}))
  e.address=deployment.data.contract_address;save()
  const data=deployment.data.contract_code
  assert([Buffer.from(data,'base64'),Buffer.from(data),Buffer.from(data.replace(/^0x/,''),'hex')].some(bytes=>bytes.equals(Buffer.from(source))))
  e.deployedSourceMatches=true;save()
  const w=(account,name,...args)=>write(account,undefined,e.address,name,args)
  await tx('open_http',w(owner,'open_lane','http-semantics',7231n,e.reviewer))
  await tx('propose_success',w(owner,'propose','http-semantics',9110n))
  await tx('propose_stale',w(owner,'propose','http-semantics',9111n))
  await tx('unauthorized',w(owner,'verify',1n),'ERROR')
  await tx('apply',w(reviewer,'verify',1n))
  await tx('duplicate',w(reviewer,'verify',1n),'ERROR')
  await tx('stale',w(reviewer,'verify',2n),'ERROR')
  await tx('open_headers',w(owner,'open_lane','header-registry',3864n,e.reviewer))
  await tx('propose_updates',w(owner,'propose','header-registry',9110n))
  await tx('block_updates',w(reviewer,'verify',3n))
  assert((await Promise.all(onFinal)).every(Boolean))
  for(const id of [1n,2n,3n])e.state[id]=JSON.parse(await read(e.address,'ticket',[id]))
  for(const name of ['http-semantics','header-registry'])e.state[name]=JSON.parse(await read(e.address,'lane',[e.owner+'/'+name]))
  save()
  assert.equal(e.state[1].status,'APPLIED')
  assert.equal(e.state['http-semantics'].current,9110)
  assert.equal(e.state[3].reason,'UPDATES_ONLY')
  assert.equal(e.state['header-registry'].current,3864)
  assert.equal(e.state[2].status,'PROPOSED')
  for(const [label,reason] of [['unauthorized','REVIEWER_REQUIRED'],['duplicate','ALREADY_REVIEWED'],['stale','STALE_REFERENCE']]) assert.equal(e.transactions[label].reason,reason)
  fs.writeFileSync('public/deployment.json',JSON.stringify({address:e.address,hash:e.transactions.deploy.hash,examples:[1,3],receipts:{1:e.transactions.apply.hash,3:e.transactions.block_updates.hash}},null,2)+'\n')
  console.log('Finalized readback verified',e.address)
}catch(error){console.error(error.message);await Promise.allSettled(onFinal);process.exitCode=1}
