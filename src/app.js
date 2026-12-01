import {chain,client,read,wait,outcome,success,write,explorer} from './chain.js'
import {renderScene} from './scene.js'
import './style.css'

const $=id=>document.getElementById(id)
const el=(tag,text='',className)=>Object.assign(document.createElement(tag),{textContent:text,className:className??''})
const link=(label,href)=>Object.assign(el('a',label),{href,target:'_blank',rel:'noopener'})
const button=(label,action)=>Object.assign(el('button',label),{type:'button',onclick:action})
let demo
const testWallets=[]
const providers=new Map()
const receipts=new Map()
const reasons={
  OBSOLETES:'Both RFC Editor entries agree on direct succession. The reference has switched.',
  UPDATES_ONLY:'The candidate updates the old RFC. Direct replacement was not confirmed, so the reference stays in place.',
  NOT_FOUND:'The catalog did not return both RFC documents. Confirm the RFC numbers and create a new proposal.',
  NO_DIRECT_SUCCESSION:'The official records show no direct replacement. The current reference stays in place.',
  REVIEWER_REQUIRED:'Only the assigned reviewer may verify this proposal.',
  ALREADY_REVIEWED:'This proposal already has a finalized decision.',
  STALE_REFERENCE:'The lane switched after this proposal was created. Propose again from the current reference.',
  CATALOG_INCONSISTENT:'The two catalog records disagree. Retry when the catalog is consistent.',
  CATALOG_UNAVAILABLE:'The source is temporarily unavailable. Recheck the proposal and retry later.'
}
let config,wallet,ticket,lane,id,busy=false,loadEpoch=0
const same=(a,b)=>Boolean(a&&b&&a.toLowerCase()===b.toLowerCase())
const address=()=>wallet?.address
const call=(method,args=[])=>read(config.address,method,args)
const display=(message,hash)=>{
  $('notice').replaceChildren(el('span',message))
  if(hash)$('notice').append(' · ',link('Explorer receipt ↗',explorer+hash))
}
const safe=async f=>{try{await f()}catch(e){display(e.shortMessage??e.message)}}
const doc=rfc=>'https://www.rfc-editor.org/rfc/rfc'+rfc+'.json'
function render(){
  renderScene(ticket)
  const article=$('record')
  article.replaceChildren()
  if(!ticket){article.append(el('h3','Select a migration'),el('p','Published migrations and their evidence are available without a wallet.'));return}
  const stale=ticket.status==='PROPOSED'&&lane.revision!==ticket.base
  const reviewer=same(lane.reviewer,address())
  const owner=same(lane.owner,address())
  article.append(el('p','MIGRATION #'+id,'eyebrow'),el('h3',lane.name),el('span',stale?'STALE':ticket.status,'tag'))
  const signals=el('div','','signals')
  for(const [name,value] of [['Active reference','RFC '+lane.current+' · rev '+lane.revision],['Requested switch','RFC '+ticket.previous+' → RFC '+ticket.candidate],['Maintainer',lane.owner],['Assigned reviewer',lane.reviewer]]){
    const field=el('div');field.append(el('span',name),el('strong',value));signals.append(field)
  }
  article.append(signals,el('p',stale?reasons.STALE_REFERENCE:reasons[ticket.reason]??'The reviewer can request a fresh RFC Editor comparison.'))
  const links=el('div','','proof-links')
  links.append(link('Previous RFC metadata ↗',doc(ticket.previous)),link('Candidate RFC metadata ↗',doc(ticket.candidate)))
  const hash=receipts.get(String(id))??config.receipts?.[String(id)]
  if(hash)links.append(link('Decision receipt ↗',explorer+hash))
  article.append(links)
  if(reviewer&&!stale&&ticket.status==='PROPOSED'){
    const verify=button('Verify and apply if eligible',()=>transact('verify',[id],'Verify RFC succession'))
    verify.className='primary';verify.disabled=busy||wallet.network!==chain.id
    article.append(verify)
  }else if(ticket.status==='PROPOSED'&&!stale)article.append(el('p',owner?'Your assigned reviewer must sign verification.':'Only the assigned reviewer can sign verification.'))
}
async function inspect(next){
  if(!config?.address)throw Error('Deployment is not configured.')
  const turn=++loadEpoch
  const raw=await call('ticket',[next])
  if(turn!==loadEpoch)return
  if(!raw)throw Error('Migration not found in finalized state.')
  const record=JSON.parse(raw)
  const nextLane=JSON.parse(await call('lane',[record.lane]))
  if(turn!==loadEpoch)return
  id=next;ticket=record;lane=nextLane;$('ticket-id').value=String(id)
  if(wallet) void safe(updateIdentity)
  render()
}
function walletDialog(){
  const area=$('providers'),actions=$('wallet-actions')
  area.replaceChildren()
  actions.replaceChildren()
  for(const {info,provider} of providers.values())area.append(button(info.name,()=>safe(async()=>{
    const [account]=await provider.request({method:'eth_requestAccounts'})
    if(!account)throw Error('The wallet did not return an account.')
    await choose({mode:info.name,address:account,provider})
    $('wallet').close()
  })))
  if(!providers.size)area.append(el('p','Connect a MetaMask, OKX Wallet or other compatible wallet extension.'))
  if(wallet?.provider&&wallet.network!==chain.id)actions.append(button('Switch to Stable Studionet',()=>safe(switchNetwork)))
  if(wallet)actions.append(button('Disconnect',()=>safe(async()=>{await choose(null);$('wallet').close()})))
  if(demo){
    actions.append(el('h4','Demo / Test Wallet'))
    actions.append(button('Create test wallet',()=>safe(async()=>{
      const account=demo.createAccount()
      const entry={mode:'Test wallet '+(testWallets.length+1),address:account.address,account}
      testWallets.push(entry);await choose(entry);$('wallet').close()
    })))
    for(const entry of testWallets)actions.append(button(entry.mode,()=>safe(async()=>{await choose(entry);$('wallet').close()})))
    if(wallet?.account)actions.append(button('Fund active test wallet',()=>safe(async()=>{
      await demo.fund(wallet.address);await updateIdentity();display('Test faucet request completed.')
    })))
    actions.append(button('Reset test wallets',()=>safe(async()=>{
      testWallets.length=0;if(wallet?.account)await choose(null);walletDialog()
    })))
  }
}
async function switchNetwork(){
  const provider=wallet.provider
  const chainId='0xf22f'
  try{await provider.request({method:'wallet_switchEthereumChain',params:[{chainId}]})}
  catch(error){
    if(error.code!==4902)throw error
    await provider.request({method:'wallet_addEthereumChain',params:[{chainId,chainName:'GenLayer Stable Studionet',
      nativeCurrency:{name:'GEN',symbol:'GEN',decimals:18},rpcUrls:chain.rpcUrls.default.http}]})
  }
  await updateIdentity();walletDialog()
}
async function updateIdentity(){
  const selected=wallet
  if(!selected){$('identity').textContent='Read-only visitor';render();return}
  selected.network=selected.provider?Number(await selected.provider.request({method:'eth_chainId'})):chain.id
  if(wallet!==selected)return
  const role=same(selected.address,lane?.owner)?'Maintainer':same(selected.address,lane?.reviewer)?'Reviewer':'Connected visitor'
  const base=selected.mode+' · '+selected.address+' · '+role+' · Chain '+selected.network
  $('identity').textContent=base+(selected.network!==chain.id?' · Switch network':'')
  render()
  try{
    const balance=await client.getBalance({address:selected.address})
    if(wallet===selected)$('identity').textContent+=' · '+(Number(balance)/1e18).toPrecision(4)+' test GEN'
  }catch{if(wallet===selected)$('identity').textContent+=' · Balance unavailable'}
}
function accountChanged(accounts){safe(()=>choose(accounts[0]?{...wallet,address:accounts[0]}:null))}
function networkChanged(){safe(updateIdentity)}
async function choose(next){
  wallet?.provider?.removeListener?.('accountsChanged',accountChanged)
  wallet?.provider?.removeListener?.('chainChanged',networkChanged)
  wallet=next
  wallet?.provider?.on?.('accountsChanged',accountChanged)
  wallet?.provider?.on?.('chainChanged',networkChanged)
  $('connect').textContent=wallet?'Wallet connected':'Connect Wallet'
  await updateIdentity()
}
window.addEventListener('eip6963:announceProvider',({detail})=>{
  providers.set(detail.info.rdns,detail)
  if($('wallet').open)walletDialog()
})
window.dispatchEvent(new Event('eip6963:requestProvider'))
for(const [name,provider] of [['OKX Wallet',window.okxwallet],['MetaMask',window.ethereum?.isMetaMask?window.ethereum:null],['Browser wallet',window.ethereum?.isMetaMask?null:window.ethereum]]){
  if(provider&&![...providers.values()].some(entry=>entry.provider===provider))providers.set(name,{info:{name},provider})
}
$('connect').onclick=()=>{walletDialog();$('wallet').showModal()}
async function transact(method,args,title,redirect){
  if(busy)return
  if(!wallet){display('Connect a wallet before signing.');$('connect').click();return}
  if(wallet.network!==chain.id){display('Switch the selected wallet to Stable Studionet (61999).');return}
  if(!config?.address){display('Deployment is not configured.');return}
  busy=true
  const signer=wallet
  const prompt=$('confirm')
  let hash
  try{
    $('intent').textContent=title+'\n'+signer.address+'\nStable Studionet (61999)'
    prompt.returnValue=''
    prompt.showModal()
    await new Promise(resolve=>prompt.addEventListener('close',resolve,{once:true}))
    if(prompt.returnValue!=='sign'){display('Signature canceled.');return}
    if(signer!==wallet)throw Error('Wallet changed. Review the action again.')
    display('Waiting for signature…')
    hash=await write(signer.account??signer.address,signer.provider,config.address,method,args)
    display('Submitted · Waiting for consensus and finality',hash)
    const result=outcome(await wait(hash))
    if(!success(result)){
      display('Finalized rejection · '+(reasons[result.reason]??result.reason??'Inspect the receipt.'),hash)
      return
    }
    try{
      if(method==='verify'){receipts.set(String(args[0]),hash);await inspect(args[0])}
      if(redirect)await redirect(hash)
      display('Finalized · Execution succeeded · State read back',hash)
    }catch{display('Execution succeeded. Read the record again before retrying.',hash)}
  }catch(error){
    display(hash?'Transaction submitted. Check its receipt before retrying.':error.code===4001?'Signature rejected.':error.shortMessage??error.message,hash)
  }finally{busy=false;render()}
}
$('lookup').onsubmit=event=>{event.preventDefault();safe(()=>inspect(BigInt($('ticket-id').value)))}
$('open-controls').onclick=()=>{
  const controls=$('controls');controls.hidden=!controls.hidden
  if(!controls.hidden)controls.scrollIntoView({block:'nearest'})
}
$('open-lane').onsubmit=event=>{
  event.preventDefault()
  const data=new FormData(event.currentTarget), name=data.get('name'), owner=address()
  transact('open_lane',[name,BigInt(data.get('current')),data.get('reviewer')],'Open reference lane '+name,async()=>{
    const created=JSON.parse(await call('lane',[owner.toLowerCase()+'/'+name]))
    if(created.name!==name)throw Error('Lane readback does not match.')
    $('propose').elements.name.value=name
  })
}
$('propose').onsubmit=event=>{
  event.preventDefault()
  const data=new FormData(event.currentTarget), name=data.get('name'), owner=address(), candidate=Number(data.get('candidate'))
  transact('propose',[name,BigInt(candidate)],'Propose RFC '+candidate,async()=>{
    const total=BigInt(await call('count'))
    for(let current=total;current>0n&&current>total-8n;current--){
      const value=JSON.parse(await call('ticket',[current]))
      if(value.lane===owner.toLowerCase()+'/'+name&&value.candidate===candidate){await inspect(current);return}
    }
    throw Error('Use the finalized migration ID.')
  })
}
safe(async()=>{
  if(import.meta.env.MODE==='demo')demo=await import('./test-wallet.js')
  const response=await fetch(new URL('deployment.json',document.baseURI))
  config=await response.json()
  if(!config.address){render();return}
  $('contract').href='https://explorer-studio.genlayer.com/address/'+config.address
  for(const [index,example] of config.examples.entries()){
    const title=index===0?'Direct replacement':'Update only'
    $('examples').append(button(title,()=>safe(async()=>{await inspect(BigInt(example));await updateIdentity()})))
  }
  const requested=new URLSearchParams(location.search).get('migration')??config.examples[0]
  if(requested)await inspect(BigInt(requested))
})
