(function(g){
const cfg=g.HOKKY_CONFIG||{}, base=String(cfg.url||'').replace(/\/$/,'');
const key=String(cfg.key||''); let unsafeKey=key.startsWith('sb_secret_');try{if(key.startsWith('eyJ'))unsafeKey=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role==='service_role'}catch{}
const configured=/^https:\/\/[a-z0-9.-]+$/.test(base)&&!!key&&!unsafeKey;
let session=null;try{session=JSON.parse(localStorage.getItem('hokky-auth-v2'))}catch{}
function persist(s){session=s;try{if(s)localStorage.setItem('hokky-auth-v2',JSON.stringify(s));else localStorage.removeItem('hokky-auth-v2')}catch{}}
async function request(path,body,token){const res=await fetch(base+path,{method:'POST',headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(body||{})});let data;try{data=await res.json()}catch{data=null}if(!res.ok)throw Error(data?.msg||data?.message||data?.error_description||('Ошибка сервера '+res.status));return data}
async function refresh(){if(!session)return null;if(session.expires_at>Date.now()/1000+60)return session;try{const d=await request('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh_token});persist({...d,expires_at:Math.floor(Date.now()/1000)+d.expires_in});return session}catch(e){persist(null);throw Error('Сессия истекла. Войдите снова.')}}
async function login(email,password){const d=await request('/auth/v1/token?grant_type=password',{email,password});persist({...d,expires_at:Math.floor(Date.now()/1000)+d.expires_in});return session}
async function logout(){const s=session;persist(null);if(s)try{await request('/auth/v1/logout',{},s.access_token)}catch{}}
async function rpc(name,args={},guest=false){const s=guest?null:await refresh();return request('/rest/v1/rpc/'+name,args,s?.access_token)}
g.API={configured,login,logout,refresh,rpc,hasSession:()=>!!session};
})(window);
