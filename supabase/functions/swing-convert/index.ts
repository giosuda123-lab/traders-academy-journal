// Supabase Edge Function: swing-convert
// Secrets: CLOUDCONVERT_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
// A PPTX is uploaded to the PRIVATE "swing-exercises" bucket by an admin.
// This function creates/monitors CloudConvert PPTX -> PDF and stores the PDF privately.
// No conversion credentials or temporary CloudConvert URLs are exposed to browsers.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const allowedOrigins=new Set(["https://tradersacademy.ge","https://www.tradersacademy.ge"]);
const getCors=(origin:string)=>({
 "Access-Control-Allow-Origin":origin,
 "Access-Control-Allow-Headers":"authorization,apikey,x-client-info,content-type",
 "Access-Control-Allow-Methods":"POST,OPTIONS",
 "Vary":"Origin","Content-Type":"application/json"
});
const acceptable=(text:string)=>/^[a-z0-9/_-]{1,180}\.pptx$/i.test(text);
Deno.serve(async req=>{
 const origin=req.headers.get("Origin")||"https://tradersacademy.ge";
 if(!allowedOrigins.has(origin))return new Response(JSON.stringify({error:"Origin not allowed"}),{status:403});
 const respond=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:getCors(origin)});
 if(req.method==="OPTIONS")return new Response(null,{headers:getCors(origin)});
 if(req.method!=="POST")return respond({error:"Method not allowed"},405);
 try{
  const url=Deno.env.get("SUPABASE_URL")!;
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const anonKey=Deno.env.get("SUPABASE_ANON_KEY")!;
  const cloudKey=Deno.env.get("CLOUDCONVERT_API_KEY")!;
  if(!url||!service||!anonKey||!cloudKey)return respond({error:"Server configuration missing"},503);
  const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
  if(!token)return respond({error:"Authorization required"},401);
  const caller=createClient(url,anonKey,{
    auth:{persistSession:false},
    global:{headers:{Authorization:"Bearer "+token}}
  });
  const {data:userData,error:userError}=await caller.auth.getUser(token);
  const user=userData?.user;
  if(userError||!user)return respond({error:"Invalid authentication"},401);
  const {data:profile,error:profileError}=await caller.from("profiles").select("is_admin").eq("id",user.id).maybeSingle();
  if(profileError){
    console.error("Swing converter could not verify admin profile",profileError.code);
    return respond({error:"Could not verify admin profile"},500);
  }
  if(profile?.is_admin!==true)return respond({error:"Admin only"},403);
  const admin=createClient(url,service,{auth:{persistSession:false}});
  const body=await req.json();
  const action=body?.action;
  const headers={Authorization:"Bearer "+cloudKey,"Content-Type":"application/json"};
  if(action==="start"){
   const source=String(body.path||"");
   if(!acceptable(source)||!source.startsWith("source/"+user.id+"/"))
    return respond({error:"Invalid source path"},400);
   const {data:signed,error:signError}=await admin.storage.from("swing-exercises").createSignedUrl(source,3600);
   if(signError||!signed?.signedUrl)return respond({error:"Source file not found"},404);
   const start=await fetch("https://api.cloudconvert.com/v2/jobs",{
     method:"POST",headers,
     body:JSON.stringify({tasks:{
       "import-file":{operation:"import/url",url:signed.signedUrl},
       "convert-pptx":{operation:"convert",input:"import-file",input_format:"pptx",output_format:"pdf"},
       "export-pdf":{operation:"export/url",input:"convert-pptx"}
     }})
   });
   const reply=await start.json();
   if(!start.ok||!reply?.data?.id)return respond({error:reply?.message||"Conversion service rejected file"},502);
   const jobId=String(reply.data.id);
   const pdfPath="pdf/"+user.id+"/"+crypto.randomUUID()+".pdf";
   const {error:saveError}=await admin.from("swing_import_jobs").insert({
     job_id:jobId,user_id:user.id,source_path:source,pdf_path:pdfPath,status:"processing"
   });
   if(saveError)return respond({error:"Cannot record conversion job"},500);
   return respond({status:"processing",jobId});
  }
  if(action==="status"){
   const jobId=String(body.jobId||"");
   if(!/^[0-9a-f-]{36}$/i.test(jobId))return respond({error:"Invalid job ID"},400);
   const {data:record}=await admin.from("swing_import_jobs").select("*").eq("job_id",jobId).eq("user_id",user.id).maybeSingle();
   if(!record)return respond({error:"Import job not found"},404);
   if(record.status==="finished")return respond({status:"finished",pdfPath:record.pdf_path});
   const check=await fetch("https://api.cloudconvert.com/v2/jobs/"+encodeURIComponent(jobId),{headers});
   const payload=await check.json();
   if(!check.ok)return respond({error:"Cannot check converter"},502);
   const job=payload?.data;
   if(job?.status==="error"){
     await admin.from("swing_import_jobs").update({status:"error"}).eq("job_id",jobId);
     return respond({error:"PowerPoint conversion failed"},422);
   }
   if(job?.status!=="finished")return respond({status:"processing"});
   const exportTask=(job.tasks||[]).find((t:{operation:string,status:string})=>t.operation==="export/url"&&t.status==="finished");
   const exportLink=exportTask?.result?.files?.[0]?.url;
   if(!exportLink)return respond({error:"Converted PDF missing"},502);
   const downloadURL=new URL(exportLink);
   if(downloadURL.protocol!=="https:"||downloadURL.hostname!=="storage.cloudconvert.com")
     return respond({error:"Unexpected export host"},502);
   const output=await fetch(exportLink);
   if(!output.ok)return respond({error:"Cannot download PDF"},502);
   const bytes=new Uint8Array(await output.arrayBuffer());
   if(bytes.byteLength>40*1024*1024||bytes.byteLength<5)
     return respond({error:"Converted PDF exceeds 40 MB or is empty"},413);
   if(String.fromCharCode(...bytes.subarray(0,4))!=="%PDF")
     return respond({error:"Unexpected converted file format"},502);
   const {error:uploadError}=await admin.storage.from("swing-exercises").upload(record.pdf_path,bytes,{
     upsert:true,contentType:"application/pdf"
   });
   if(uploadError)return respond({error:"Cannot store converted PDF: "+uploadError.message},500);
   await admin.from("swing_import_jobs").update({status:"finished"}).eq("job_id",jobId);
   return respond({status:"finished",pdfPath:record.pdf_path});
  }
  return respond({error:"Unknown action"},400);
 }catch(error){
  return respond({error:error instanceof Error?error.message:"Conversion request failed"},500);
 }
});
