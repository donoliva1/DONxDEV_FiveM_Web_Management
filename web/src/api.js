const API=import.meta.env.VITE_API_BASE_URL||'http://localhost:3001';
export async function api(path,options={}) {
  const r=await fetch(API+path,{...options,credentials:'include',headers:{'Content-Type':'application/json',...(options.headers||{})}});
  const data=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(data.error||'Request failed');
  return data;
}
export const apiBase=API;
