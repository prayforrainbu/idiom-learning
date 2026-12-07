/* Production candidate. Auth credentials and tokens are held in memory; no browser storage. */
(function(root){
'use strict';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function createAdminClient({origin,fetcher,now=Date.now,config={}}){
 const BASE=config.base,ORIGIN=config.origin;
 let token=null,key=null,userId=null,factors=[],verifiedUntil=0,generation=0,phase='locked';
 const clear=()=>{generation++;token=null;key=null;userId=null;factors=[];verifiedUntil=0;phase='locked';};
 const state=()=>phase==='authorized'&&now()>=verifiedUntil?'locked':phase;
 async function call(path,method,body,access=token,apiKey=key){
  if(config.management!==true||origin!=='https://prayforrainbu.github.io'||origin!==ORIGIN||!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(BASE||'')||apiKey!==config.publishableKey||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(apiKey||''))throw Error('服務環境或公開金鑰無效');
  const headers={apikey:apiKey,'Content-Type':'application/json'};if(access)headers.Authorization='Bearer '+access;
  const r=await fetcher(BASE+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('伺服器驗證未完成（HTTP '+r.status+'）');
  if(r.status===204)return null;return r.json();
 }
 function requireCurrent(g){if(g!==generation)throw Error('登入已取消');}
 function claims(t){try{const p=t.split('.');if(p.length!==3)throw Error();return JSON.parse(atob(p[1].replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(p[1].length/4)*4,'=')));}catch{throw Error('憑證格式錯誤');}}
 function expiry(t){const c=claims(t),sec=now()/1000;const stamp=Array.isArray(c.amr)?Math.max(-Infinity,...c.amr.filter(x=>x?.method==='totp'&&Number.isFinite(x.timestamp)&&x.timestamp<=sec).map(x=>x.timestamp)):-Infinity;if(c.sub!==userId||c.aal!=='aal2'||!uuid.test(c.session_id||'')||!Number.isFinite(c.exp)||c.exp<=sec||sec-stamp>=1800)throw Error('多因素驗證無效或已到期');return Math.min(c.exp,stamp+1800)*1000;}
 async function signIn({email,password,publishableKey}){
  clear();const g=generation;try{key=publishableKey;if(typeof email!=='string'||!email.trim()||typeof password!=='string'||!password)throw Error('請填寫登入資料');
   const s=await call('/auth/v1/token?grant_type=password','POST',{email,password},null);requireCurrent(g);if(typeof s?.access_token!=='string')throw Error('登入回應無效');token=s.access_token;
   const u=await call('/auth/v1/user','GET');requireCurrent(g);if(u?.app_metadata?.idiom_admin!==true||u.is_anonymous!==false||!uuid.test(u.id||'')||claims(token).sub!==u.id)throw Error('沒有管理者權限');userId=u.id;
   factors=(Array.isArray(u.factors)?u.factors:[]).filter(f=>f.factor_type==='totp'&&f.status==='verified'&&uuid.test(f.id));if(!factors.length)throw Error('尚未設定有效的 TOTP');phase='mfa';return factors.map((f,i)=>({id:f.id,label:'驗證裝置 '+(i+1)}));
  }catch(e){if(g===generation)clear();throw e;}
 }
 async function check(){const g=generation;try{if(!token)throw Error('請重新登入');const until=expiry(token);const r=await call('/functions/v1/smooth-service','POST',{action:'admin_auth_check'});requireCurrent(g);if(r?.success!==true||r.admin_authorized!==true||until<=now())throw Error('未取得伺服器授權');verifiedUntil=until;phase='authorized';return true;}catch(e){if(g===generation)clear();throw e;}}
 async function verify(factor,code){const g=generation;try{if(phase!=='mfa'||!factors.some(f=>f.id===factor)||!/^\d{6}$/.test(code))throw Error('驗證資料錯誤');const c=await call('/auth/v1/factors/'+factor+'/challenge','POST',{});requireCurrent(g);if(!uuid.test(c?.id||''))throw Error('驗證挑戰無效');const r=await call('/auth/v1/factors/'+factor+'/verify','POST',{challenge_id:c.id,code});requireCurrent(g);if(typeof r?.access_token!=='string')throw Error('驗證回應無效');token=r.access_token;return await check();}catch(e){if(g===generation)clear();throw e;}}
 async function logout(){const t=token,k=key;clear();if(t)await call('/auth/v1/logout?scope=local','POST',{},t,k);}
 async function manage(action,args={}){if(!['admin_feedback_list','admin_feedback_status','admin_feedback_delete'].includes(action)||state()!=='authorized')throw Error('未授權');const g=generation;await check();requireCurrent(g);const r=await call('/functions/v1/smooth-service','POST',{...args,action});requireCurrent(g);if(state()!=='authorized'||r?.success!==true)throw Error('操作未確認');return r;}
 return {signIn,verify,check,logout,clear,state,manage};
}
if(typeof module!=='undefined'&&module.exports)module.exports={createAdminClient};else root.createAdminClient=createAdminClient;
})(globalThis);
