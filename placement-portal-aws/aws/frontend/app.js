const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function cognito(action,body){
  const r=await fetch(`https://cognito-idp.${CFG.region}.amazonaws.com/`,{method:'POST',headers:{'Content-Type':'application/x-amz-json-1.1','X-Amz-Target':'AWSCognitoIdentityProviderService.'+action},body:JSON.stringify({ClientId:CFG.client,...body})});
  const d=await r.json();if(!r.ok)throw Error(d.message);return d;
}
async function call(url,method='GET',body){
  const r=await fetch(CFG.api+'/'+url,{method,headers:{Authorization:sessionStorage.token,'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
  if(r.status===401)sessionStorage.clear();
  const d=await r.json();if(!r.ok)throw Error(d.error||d.message);return d;
}
async function api(url,method='GET',body){
  if(url==='logout')return sessionStorage.clear();
  if(url==='signup')await cognito('SignUp',{Username:body.email,Password:body.password,UserAttributes:[{Name:'email',Value:body.email},{Name:'name',Value:body.name}]});
  if(url==='login'||url==='signup'){
    const d=await cognito('InitiateAuth',{AuthFlow:'USER_PASSWORD_AUTH',AuthParameters:{USERNAME:body.email,PASSWORD:body.password}});
    if(!d.AuthenticationResult)throw Error('This account needs a permanent password');
    sessionStorage.token=d.AuthenticationResult.IdToken;return;
  }
  if(!sessionStorage.token)throw Error('Please log in');
  if(url==='resume'){
    const p=await call('resume','POST'),f=new FormData();
    Object.entries(p.fields).forEach(([k,v])=>f.append(k,v));f.append('file',body);
    if(!(await fetch(p.url,{method:'POST',body:f})).ok)throw Error('Upload failed. Use a PDF under 2 MB');
    return;
  }
  return call(url,method,body);
}
const input=(n,l,t='text',v='',x='required')=>`<label>${l}<br><input name="${n}" type="${t}" value="${esc(v)}" ${x}></label>`;
let page='Dashboard',timer;
const STAGES=['Applied','Shortlisted','Interview','Selected','Rejected'];
const card=(h,extra='')=>`<div class="card">${h}${extra}</div>`;
const stat=(n,l)=>card(`<b class="big">${n}</b>${l}`);
async function show(){
  let me;try{me=await api('me')}catch{me=null}
  if(!me){$('#view').innerHTML=`<div class="login"><h1>Campus Placement Portal</h1><div class="grid"><form data-f="login"><h2>Log in</h2>${input('email','Email','email')}${input('password','Password','password')}<button>Log in</button></form>
<form data-f="signup"><h2>Student sign up</h2>${input('name','Name')}${input('email','Email','email')}${input('password','Password (8+, with A-z, number, symbol)','password','','required minlength="8"')}<button>Create account</button></form></div></div>`;return}
  const admin=me.role==='admin',[drives,tasks]=await Promise.all([api('drives'),api('tasks')]);
  const apps=admin?await api('admin/apps'):drives.filter(d=>d.status);
  const subs=admin?await api('admin/subs'):[];
  const pages=admin?['Dashboard','Drives','Applications','Assignments']:['Dashboard','Profile','Drives','Applications','Assignments'];
  if(!pages.includes(page))page='Dashboard';
  let h='';
  if(page==='Dashboard')h=`<p>Welcome, ${esc(me.name)}</p><div class="grid">${stat(drives.length,'Placement drives')}${stat(apps.length,'Applications')}${stat(apps.filter(a=>a.status==='Selected').length,'Selected')}${stat(admin?subs.length:tasks.filter(t=>!t.answer).length,admin?'Submissions':'Pending assignments')}</div>`;
  if(page==='Profile')h=`<form data-f="profile">${input('roll','Roll number','text',me.roll)}${input('branch','Branch','text',me.branch)}${input('cgpa','CGPA','number',me.cgpa,'required min="0" max="10" step="0.01"')}${input('skills','Skills','text',me.skills,'')}<button>Save profile</button></form>`+card(`<p>Resume: ${me.resume?`uploaded. <a href="#" data-resume="${me.id}">Download</a>`:'not uploaded'}</p><input id="cv" type="file" accept=".pdf" aria-label="Upload resume">`);
  if(page==='Drives')h=(admin?`<form data-f="drives"><h3>Post a drive</h3>${input('company','Company')}${input('role','Role')}${input('package','Package')}${input('cgpa','Minimum CGPA','number','','required min="0" max="10" step="0.1"')}${input('deadline','Deadline','date')}<button>Post drive</button></form>`:'')+'<div class="grid">'+drives.map(d=>card(`<h3>${esc(d.role)}</h3><p>${esc(d.company)}<br>${esc(d.package)}, CGPA ${d.cgpa}+<br>Apply by ${esc(d.deadline)}</p>`,admin?`<button data-del="${d.id}">Delete</button>`:d.status?`<b>${d.status}</b>`:`<button data-apply="${d.id}">Apply</button>`)).join('')+'</div>';
  if(page==='Applications')h=apps.map(a=>card(admin?`<p>${esc(a.name)} (${esc(a.roll)}), CGPA ${a.cgpa}<br>${esc(a.role)} at ${esc(a.company)}<br><a href="#" data-resume="${a.uid}">Resume</a></p><select aria-label="Status" data-st="${a.id}">${STAGES.map(s=>`<option ${s===a.status?'selected':''}>${s}</option>`).join('')}</select>`:`<h3>${esc(a.role)} at ${esc(a.company)}</h3>Status: <b>${a.status}</b>`)).join('')||card('No applications yet.');
  if(page==='Assignments')h=(admin?`<form data-f="tasks"><h3>Give an assignment</h3>${input('title','Title')}${input('details','Details')}${input('due','Due date','date')}<button>Assign</button></form>`:'')+tasks.map(t=>card(`<h3>${esc(t.title)}</h3><p>${esc(t.details)}<br>Due ${esc(t.due)}</p>`,admin?'':`<form data-task="${t.id}"><textarea name="answer" aria-label="Your answer" required>${esc(t.answer)}</textarea><button>${t.answer?'Update answer':'Submit answer'}</button></form>`)).join('')+(admin?'<h2>Submissions</h2>'+(subs.map(s=>card(`<b>${esc(s.name)}</b>: ${esc(s.title)}<p>${esc(s.answer)}</p>`)).join('')||card('None yet.')):'');
  $('#view').innerHTML=`<div class="shell"><aside><h2>Campus Placement Portal</h2>${pages.map(p=>`<button data-page="${p}" class="${p===page?'on':''}">${p}</button>`).join('')}<button id="out">Log out</button></aside><main><h1>${page}</h1>${h}</main></div>`;
}
function toast(t,bad){const m=$('#msg');m.textContent=t;m.className=bad?'bad':'';clearTimeout(timer);timer=setTimeout(()=>m.textContent='',4000)}
async function act(fn,ok){try{await fn();await show();if(ok)toast(ok)}catch(e){toast(e.message,true)}}
document.addEventListener('submit',e=>{e.preventDefault();const {f,task}=e.target.dataset,body=Object.fromEntries(new FormData(e.target));
  if(task)act(()=>api(`tasks/${task}/submit`,'POST',body),'Answer submitted');
  else act(()=>api(f,f==='profile'?'PUT':'POST',body),{profile:'Profile saved',drives:'Drive posted',tasks:'Assignment given',login:'Logged in',signup:'Account created'}[f])});
document.addEventListener('click',e=>{const {apply,del,page:p}=e.target.dataset;
  if(p){page=p;show()}
  if(e.target.id==='out')act(()=>api('logout','POST'),'Logged out');
  if(apply)act(()=>api(`drives/${apply}/apply`,'POST'),'Application sent');
  if(del)act(()=>api('drives/'+del,'DELETE'),'Drive deleted')});
document.addEventListener('change',e=>{const t=e.target;
  if(t.id==='cv')act(()=>api('resume','POST',t.files[0]),'Resume uploaded');
  if(t.dataset.st)act(()=>api('admin/apps/'+t.dataset.st,'PUT',{status:t.value}),'Status updated')});
show();
document.addEventListener('click',async e=>{const id=e.target.dataset.resume;if(!id)return;e.preventDefault();
  try{location.href=(await api('resume/'+id)).url}catch(x){toast(x.message,true)}});
