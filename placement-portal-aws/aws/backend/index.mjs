import {DynamoDBClient} from '@aws-sdk/client-dynamodb';
import {DynamoDBDocumentClient,GetCommand,PutCommand,DeleteCommand,paginateQuery} from '@aws-sdk/lib-dynamodb';
import {S3Client,GetObjectCommand,HeadObjectCommand} from '@aws-sdk/client-s3';
import {createPresignedPost} from '@aws-sdk/s3-presigned-post';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
const db=DynamoDBDocumentClient.from(new DynamoDBClient({})),s3=new S3Client({});
const {TABLE:TableName,BUCKET:Bucket}=process.env;
const get=async(pk,sk)=>(await db.send(new GetCommand({TableName,Key:{pk,sk}}))).Item;
const put=(pk,sk,v)=>db.send(new PutCommand({TableName,Item:{...v,pk,sk}}));
const del=(pk,sk)=>db.send(new DeleteCommand({TableName,Key:{pk,sk}}));
async function list(pk){
  const out=[];
  for await(const p of paginateQuery({client:db},{TableName,KeyConditionExpression:'pk=:p',ExpressionAttributeValues:{':p':pk}}))out.push(...p.Items);
  return out;
}
const reply=(body,statusCode=200)=>({statusCode,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
const bad=(error,code=400)=>reply({error},code);
const key=id=>`resumes/${id}.pdf`;
const hasResume=id=>s3.send(new HeadObjectCommand({Bucket,Key:key(id)})).then(()=>true,()=>false);
export async function handler(e){
  const c=e.requestContext.authorizer.jwt.claims,uid=c.sub;
  const admin=/\badmin\b/.test(c['cognito:groups']||'');
  const m=e.requestContext.http.method,[res,id,sub]=e.rawPath.slice(1).split('/');
  const b=e.body?JSON.parse(e.body):{};
  const me=await get('USER',uid)||{};
  const route=`${m} ${res}`;
  if(route==='GET me')return reply({...me,id:uid,name:c.name||c.email,role:admin?'admin':'student',resume:await hasResume(uid)});
  if(route==='GET resume'){
    if(!admin&&id!==uid)return bad('Not allowed',403);
    return reply({url:await getSignedUrl(s3,new GetObjectCommand({Bucket,Key:key(id)}),{expiresIn:60})});
  }
  if(route==='GET drives'){
    const [d,a]=await Promise.all([list('DRIVE'),list('APP')]);
    return reply(d.map(x=>({...x,id:x.sk,status:a.find(y=>y.sk===`${x.sk}_${uid}`)?.status})));
  }
  if(route==='GET tasks'){
    const [t,s]=await Promise.all([list('TASK'),list('SUB')]);
    return reply(t.map(x=>({...x,id:x.sk,answer:s.find(y=>y.sk===`${x.sk}_${uid}`)?.answer})));
  }
  if(admin){
    if(route==='POST drives'){
      if(!b.company||!b.role||!b.deadline)return bad('Fill company, role and deadline');
      await put('DRIVE',crypto.randomUUID(),{company:b.company,role:b.role,package:b.package,cgpa:Number(b.cgpa)||0,deadline:b.deadline});return reply({});
    }
    if(route==='DELETE drives'){
      await del('DRIVE',id);
      for(const a of await list('APP'))if(a.sk.startsWith(id+'_'))await del('APP',a.sk);
      return reply({});
    }
    if(route==='POST tasks'){
      if(!b.title||!b.due)return bad('Title and due date are required');
      await put('TASK',crypto.randomUUID(),{title:b.title,details:b.details,due:b.due});return reply({});
    }
    if(route==='GET admin'){
      const [rows,users,other]=await Promise.all([list(id==='apps'?'APP':'SUB'),list('USER'),list(id==='apps'?'DRIVE':'TASK')]);
      return reply(rows.map(r=>{const [x,u]=r.sk.split('_'),p=users.find(v=>v.sk===u),o=other.find(v=>v.sk===x);
        return {...o,...p,id:r.sk,uid:u,status:r.status,answer:r.answer}}));
    }
    if(route==='PUT admin'){
      const a=await get('APP',decodeURIComponent(sub));
      if(!a||!['Applied','Shortlisted','Interview','Selected','Rejected'].includes(b.status))return bad('Bad request');
      await put('APP',a.sk,{status:b.status});return reply({});
    }
    return bad('Not found',404);
  }
  if(route==='PUT profile'){
    const cgpa=Number(b.cgpa);
    if(!(cgpa>=0&&cgpa<=10))return bad('CGPA must be 0 to 10');
    await put('USER',uid,{name:c.name,roll:b.roll,branch:b.branch,cgpa,skills:b.skills});return reply({});
  }
  if(route==='POST resume')return reply(await createPresignedPost(s3,{Bucket,Key:key(uid),Expires:60,Fields:{'Content-Type':'application/pdf'},Conditions:[['content-length-range',1,2097152]]}));
  if(route==='POST drives'&&sub==='apply'){
    const d=await get('DRIVE',id);
    if(!d)return bad('Drive not found',404);
    if(me.cgpa===undefined||!await hasResume(uid))return bad('Save your profile and upload a resume first');
    if(me.cgpa<d.cgpa)return bad('Your CGPA is below the cutoff');
    if(d.deadline<new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}))return bad('Deadline has passed');
    if(!await get('APP',`${id}_${uid}`))await put('APP',`${id}_${uid}`,{status:'Applied'});
    return reply({});
  }
  if(route==='POST tasks'&&sub==='submit'){
    if(!String(b.answer||'').trim()||!await get('TASK',id))return bad('Write an answer first');
    if(!me.name)await put('USER',uid,{...me,name:c.name});
    await put('SUB',`${id}_${uid}`,{answer:b.answer});return reply({});
  }
  return bad('Not allowed',403);
}
