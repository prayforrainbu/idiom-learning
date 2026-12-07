/* Origin-wide exclusive writer. No localStorage lease/timer fallback. */
(function(root){'use strict';
 const LOCK_NAME='idiom-learning:local-writer:v1';
 function createWriterLease(locks){
   let state='pending', released=false, started=false, releaseHold=null;
   let resolveReady;const ready=new Promise(r=>{resolveReady=r;});
   const settle=s=>{state=s;resolveReady(s);};
   const api=Object.freeze({ready, state:()=>state, owned:()=>state==='owned'&&!released,
     assertOwned(){if(!api.owned())throw Error('此分頁為唯讀，請關閉其他成語學習樂園分頁後重新整理。');},
     start(){if(started||released)return ready;started=true;
       if(!locks||typeof locks.request!=='function'){settle('unsupported');return ready;}
       try{Promise.resolve(locks.request(LOCK_NAME,{mode:'exclusive',ifAvailable:true},lock=>{
         if(released){settle('released');return;}
         if(!lock){settle('busy');return;}
         return new Promise(resolve=>{releaseHold=resolve;settle('owned');});
       })).catch(()=>{if(!released){releaseHold=null;settle('error');}});}
       catch{settle('error');}return ready;},
     release(){if(released)return;released=true;settle('released');const release=releaseHold;releaseHold=null;release?.();}
   });return api;
 }
 if(typeof module==='object'&&module.exports){module.exports={createWriterLease,LOCK_NAME};return;}
 let nativeLocks;try{nativeLocks=root.navigator?.locks;}catch{}
 const lease=createWriterLease(nativeLocks);Object.defineProperty(root,'learningWriteLease',{value:lease,writable:false,configurable:false});
 root.addEventListener('pagehide',()=>lease.release());
 root.addEventListener('pageshow',e=>{if(e.persisted)root.location.reload();});
 // The original scripts are inert until ownership has been decided. In a writer,
 // every startup read happens after the browser actually grants the lock.
 async function boot(){
   const state=await lease.start();if(state==='released')return;
   const note=root.document.getElementById('learningWriteNotice');
   if(note&&state!=='owned'){note.hidden=false;note.textContent=state==='busy'?'另一個分頁正在使用學習資料。本分頁僅供閱讀；若要儲存，請關閉其他成語學習樂園分頁後重新整理。':'此瀏覽器目前無法提供安全的跨分頁寫入鎖。學習資料維持唯讀，請改用支援 Web Locks 的最新版瀏覽器。';}
   try{
     for(const source of root.document.querySelectorAll('script[type="application/x-idiom-script"]')){
       if(lease.state()==='released')return;
       const script=root.document.createElement('script');const src=source.getAttribute('src');
       if(src){script.src=src;script.async=false;await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=()=>reject(Error('程式載入失敗：'+src));root.document.body.appendChild(script);});}
       else{script.textContent=source.textContent;root.document.body.appendChild(script);}
     }
   }catch(e){lease.release();if(note){note.hidden=false;note.textContent='網站程式載入失敗，已停止學習資料寫入。請重新整理。';}console.error(e);}
 }
 void boot();
})(typeof window==='object'?window:globalThis);
