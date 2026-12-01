import {createAccount} from 'genlayer-js'
import {client} from './chain.js'

export {createAccount}
export async function fund(address){
  try { await client.request({method:'sim_fundAccount',params:[address,1000000000000000000]}) }
  catch(e){if(!/\n0x[\da-f]{64}$/i.test(e.message))throw e}
}
