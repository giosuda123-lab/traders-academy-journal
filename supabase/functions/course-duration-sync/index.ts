// Admin-only metadata sync. Does not change video URLs, tokens, or enrollments.
import { createClient } from "npm:@supabase/supabase-js@2";
const COURSE_ID="price-action-preview";
const LIBRARY_ID="813673";
const origins=new Set(["https://tradersacademy.ge","https://www.tradersacademy.ge"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
Deno.serve(async req=>{
 const origin=req.headers.get("origin")||"https://tradersacademy.ge";
 const headers={"Access-Control-Allow-Origin":origins.has(origin)?origin:"https://tradersacademy.ge","Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"};
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(!origins.has(origin))return reply({message:"Origin not allowed"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply({message:"Method not allowed"},405);
 try{
  const bearer=req.headers.get("authorization")||"";
  if(!bearer.startsWith("Bearer "))return reply({message:"Login required"},401);
  const url=Deno.env.get("SUPABASE_URL");
  const key="sb_publishable_rcMEGjuzhrugF4UiMmfr8g_5ciBAbu-";
  if(!url)return reply({message:"Server is not configured"},503);
  // Same public key and signed-in user context as the course admin UI.
  // All reads and updates remain subject to existing RLS policies.
  const db=createClient(url,key,{
   global:{headers:{Authorization:bearer}},
   auth:{persistSession:false,autoRefreshToken:false}
  });
  const {data:auth,error:authError}=await db.auth.getUser(bearer.slice(7));
  if(authError||!auth.user)return reply({message:"Invalid login"},401);
  const {data:profile,error:profileError}=await db.from("profiles").select("is_admin").eq("id",auth.user.id).maybeSingle();
  if(profileError){
   console.error("Duration sync profile lookup failed",profileError.code);
   return reply({message:"Administrator profile lookup failed",code:profileError.code},500);
  }
  if(profile?.is_admin!==true)return reply({message:"Administrator access required"},403);
  const streamKey=Deno.env.get("BUNNY_STREAM_API_KEY");
  if(!streamKey)return reply({message:"BUNNY_STREAM_API_KEY is not configured"},503);
  const {data:modules,error:moduleError}=await db.from("course_modules").select("id").eq("course_id",COURSE_ID);
  if(moduleError)throw moduleError;
  const durations:{id:string;seconds:number}[]=[];
  let updated=0,unchanged=0,unavailable=0;
  if(!modules?.length)return reply({ok:true,durations,updated,unchanged,unavailable});
  // Page the curriculum instead of relying on the default PostgREST row limit.
  const lessons:{id:string;duration_seconds:number|null}[]=[];
  for(let offset=0;;offset+=200){
   const {data,error}=await db.from("course_lessons").select("id,duration_seconds").in("module_id",modules.map(m=>m.id)).order("id").range(offset,offset+199);
   if(error)throw error;lessons.push(...(data||[]));if(!data||data.length<200)break;
  }
  const bindings=new Map<string,string>();
  for(let i=0;i<lessons.length;i+=100){
   const {data,error}=await db.from("course_lesson_videos").select("lesson_id,bunny_video_id,youtube_video_id").in("lesson_id",lessons.slice(i,i+100).map(l=>l.id));
   if(error)throw error;
   for(const row of data||[])if(!row.youtube_video_id&&typeof row.bunny_video_id==="string"&&uuid.test(row.bunny_video_id))bindings.set(row.lesson_id,row.bunny_video_id.toLowerCase());
  }
  // Only read metadata, never download video bytes. List the library once.
  const wanted=new Set(bindings.values()),metadata=new Map<string,number>();
  if(wanted.size){
   for(let page=1;page<=100;page++){
    const res=await fetch("https://video.bunnycdn.com/library/"+LIBRARY_ID+"/videos?page="+page+"&itemsPerPage=100",{headers:{AccessKey:streamKey,Accept:"application/json"},signal:AbortSignal.timeout(10000)});
    if(!res.ok)return reply({message:"Bunny metadata request failed ("+res.status+")"},502);
    const json=await res.json();
    if(!Array.isArray(json.items))return reply({message:"Unexpected Bunny metadata response"},502);
    for(const video of json.items){
     const id=typeof video.guid==="string"?video.guid.toLowerCase():"";
     const length=Number(video.length);
     if(wanted.has(id)&&Number.isFinite(length)&&length>0&&length<=2147483647)metadata.set(id,Math.round(length));
    }
    if(metadata.size===wanted.size||json.items.length===0||Number.isFinite(Number(json.totalItems))&&page*100>=Number(json.totalItems))break;
    if(page===100)return reply({message:"Library pagination limit reached; no changes made"},502);
   }
  }
  for(let i=0;i<lessons.length;i+=8)await Promise.all(lessons.slice(i,i+8).map(async l=>{
   const seconds=metadata.get(bindings.get(l.id)||"");
   if(!seconds){unavailable++;return;}
   if(l.duration_seconds===seconds){unchanged++;durations.push({id:l.id,seconds});return;}
   let query=db.from("course_lessons").update({duration_seconds:seconds}).eq("id",l.id);
   query=l.duration_seconds===null?query.is("duration_seconds",null):query.eq("duration_seconds",l.duration_seconds);
   const {data,error}=await query.select("id").maybeSingle();
   if(error||!data){unavailable++;return;}
   updated++;durations.push({id:l.id,seconds});
  }));
  return reply({ok:true,durations,updated,unchanged,unavailable});
 }catch(e){console.error("course-duration-sync failed",e instanceof Error?e.name:"database or metadata error");return reply({message:"Duration sync temporarily unavailable"},500)}
});
