import assert from 'node:assert/strict'
import fs from 'node:fs'
import {chromium} from 'playwright-core'
import {read,client,outcome} from '../src/chain.js'

const prod=process.env.SWITCHBOARD_PROD||'http://127.0.0.1:4173/'
const demo=process.env.SWITCHBOARD_DEMO||'http://127.0.0.1:4174/'
const output=process.argv[2]||'evidence/browser.json'
if(fs.existsSync(output))throw Error('Choose a new evidence path')
const config=JSON.parse(fs.readFileSync('public/deployment.json'))
const launch={executablePath:process.env.SWITCHBOARD_CHROME,channel:process.env.SWITCHBOARD_CHROME_CHANNEL,
  args:process.env.SWITCHBOARD_CHROME_ARGS?JSON.parse(process.env.SWITCHBOARD_CHROME_ARGS):undefined}
const report={address:config.address,signing:'Browser Demo accounts',viewports:[],transactions:{},state:{}}
const save=()=>fs.writeFileSync(output,JSON.stringify(report,(_,v)=>typeof v==='bigint'?String(v):v,2)+'\n')
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const walletLabel='Connect Wallet'
async function prepare(page){
  if(!process.env.SWITCHBOARD_RELAY)return
  await page.route('https://studio.genlayer.com/api',async route=>{
    const r=route.request()
    const response=await fetch(r.url(),{method:'POST',headers:{'content-type':'application/json'},body:r.postData(),signal:AbortSignal.timeout(60000)})
    await route.fulfill({status:response.status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:await response.text()})
  })
}
for(const [width,height] of [[1440,1000],[390,844]]){
  const browser=await chromium.launch(launch)
  try{
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'})
    await prepare(page)
    await page.goto(prod)
    await page.getByText('Reference switched',{exact:true}).waitFor({timeout:60000})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    await page.getByRole('button',{name:walletLabel}).click()
    assert.equal(await page.getByText('Demo / Test Wallet',{exact:true}).count(),0)
    await page.getByRole('button',{name:'Close',exact:true}).click()
    await page.getByRole('button',{name:'Update only',exact:true}).click()
    await page.getByText('Reference held',{exact:true}).waitFor()
    await page.screenshot({path:'evidence/viewport-'+width+'.png',animations:'disabled'})
    report.viewports.push({width,height,readOnly:true,overflow:false,formalWalletEntry:true})
    save()
  }finally{await browser.close()}
}
const browser=await chromium.launch(launch)
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'})
  await prepare(page)
  await page.goto(demo)
  await page.getByText('Reference switched',{exact:true}).waitFor({timeout:60000})
  async function walletMenu(){await page.locator('#connect').click()}
  async function walletAction(name){await page.getByRole('button',{name,exact:true}).click()}
  async function currentAddress(){
    await page.locator('#identity').filter({hasText:/0x[0-9a-f]{40}/i}).waitFor()
    return (await page.locator('#identity').innerText()).match(/0x[0-9a-f]{40}/i)[0]
  }
  async function newWallet(){
    await walletMenu()
    await walletAction('Create test wallet')
    const address=await currentAddress()
    await walletMenu()
    await walletAction('Fund active test wallet')
    await page.getByText('Test faucet request completed.',{exact:true}).waitFor({timeout:60000})
    await walletAction('Close')
    for(let i=0;await client.getBalance({address})===0n;i++){assert(i<20);await delay(2000)}
    return address
  }
  report.owner=(await newWallet()).toLowerCase()
  report.reviewer=(await newWallet()).toLowerCase()
  assert.notEqual(report.owner,report.reviewer)
  await walletMenu()
  await walletAction('Test wallet 1')
  async function sign(label,click){
    const previous = await page.locator('#notice a').getAttribute('href',{timeout:1000}).catch(()=>null)
    await click()
    await page.getByRole('button',{name:'Sign and send',exact:true}).click()
    const receipt=page.locator('#notice a')
    await page.waitForFunction(prior=>{
      const next=document.querySelector('#notice a')?.href
      return next && next!==prior
    },previous,{timeout:90000})
    const hash=(await receipt.getAttribute('href')).split('/').at(-1)
    assert.match(hash,/^0x[\da-f]{64}$/)
    report.transactions[label]={hash};save()
    console.log(label,hash)
    await page.getByText('Finalized · Execution succeeded · State read back',{exact:true}).waitFor({timeout:300000})
    const transaction=await client.getTransaction({hash})
    assert.equal(transaction.from_address.toLowerCase(),label==='apply'?report.reviewer:report.owner)
    const result=outcome(transaction)
    assert.equal(result.status,'FINALIZED')
    assert.equal(result.execution,'SUCCESS')
    assert.equal(result.consensus,'MAJORITY_AGREE')
    Object.assign(report.transactions[label],result);save()
  }
  await page.getByRole('button',{name:'Maintain a reference',exact:true}).click()
  const lane=page.locator('#open-lane')
  await lane.getByLabel('Lane name').fill('browser-http')
  await lane.getByLabel('Current RFC number').fill('7231')
  await lane.getByLabel('Reviewer wallet').fill(report.reviewer)
  await sign('open',()=>lane.getByRole('button',{name:'Sign lane creation'}).click())
  const proposal=page.locator('#propose')
  await proposal.getByLabel('Candidate RFC number').fill('9110')
  await sign('proposal',()=>proposal.getByRole('button',{name:'Sign proposal'}).click())
  const id=BigInt(await page.locator('#ticket-id').inputValue())
  await walletMenu()
  await walletAction('Test wallet 2')
  await sign('apply',()=>page.getByRole('button',{name:'Verify and apply if eligible'}).click())
  report.id=String(id)
  report.state.ticket=JSON.parse(await read(config.address,'ticket',[id]))
  report.state.lane=JSON.parse(await read(config.address,'lane',[report.owner+'/browser-http']))
  assert.equal(report.state.ticket.status,'APPLIED')
  assert.equal(report.state.lane.current,9110)
  save()
}finally{await browser.close()}
