import {test,expect} from 'bun:test';
import trigger from '../shared/vendor/autotrigger.js';
import capture from '../shared/vendor/capture.js';
import data from '../shared/vendor/character-data.js';

const greeting='Nick the shopkeeper waves to {{user}}.\n"Welcome, {{user}}!"';
const persona={id:'owned-persona',name:'{{user}}',captureChat:{id:'owned-chat',greeting:{id:'1',text:greeting}}};
const request=()=>({chat:{id:'owned-chat',persona_id:persona.id},profile:{id:'account-id',name:'Nick',user_name:'nick-account',user_appearance:'Private persona description'},profiles:[{id:'old-persona',name:'Nick'}],personas:[{id:'old-persona',name:'Nick'}],chatMessages:[{id:1,is_bot:true,message:greeting.replaceAll('{{user}}','Nick')},{id:2,is_bot:false,message:'Nick the shopkeeper',persona_id:'old-persona'}],forcedPromptGenerationCacheRefetch:{character:true}});
const snapshot=()=>({chat:{id:'owned-chat',persona_id:persona.id},chatMessages:[{id:1,is_bot:true,is_main:true,message:greeting}]});

test('temporary chat creation binds the placeholder persona before the web client loads',async()=>{
 const requests:any[]=[];
 const page={evaluate:async(_fn:any,args:any)=>{requests.push(args);return {status:200,body:JSON.stringify({id:'owned-chat'})};}};
 expect(await trigger.createChat(page,'character-id',persona.id)).toBe('owned-chat');
 expect(JSON.parse(requests[0].i.body)).toEqual({character_id:'character-id',persona_id:'owned-persona'});
 expect(requests[0].u).toBe('https://janitorai.com/hampter/chats');
});

test('persisted persona verification returns only the owned chat and unrendered greeting',async()=>{
 const requests:any[]=[];
 const page={evaluate:async(_fn:any,args:any)=>{requests.push(args);return {status:200,body:JSON.stringify(snapshot())};}};
 expect(await trigger.getCaptureChat(page,'owned-chat',persona.id)).toEqual(persona.captureChat);
 expect(requests[0].u).toBe('https://janitorai.com/hampter/chats/owned-chat');
});

test('unconfirmed personas or ambiguous greetings fail before capture instead of using account defaults',async()=>{
 for(const change of [(s:any)=>s.chat.persona_id='Nick-persona',(s:any)=>s.chat.id='other-chat',(s:any)=>s.chatMessages=[],(s:any)=>s.chatMessages.push({...s.chatMessages[0],id:2}),(s:any)=>s.chatMessages[0].message=null]){
  const source=snapshot();change(source);
  await expect(trigger.getCaptureChat({evaluate:async()=>({status:200,body:JSON.stringify(source)})},'owned-chat',persona.id)).rejects.toThrow();
 }
 await expect(trigger.getCaptureChat({evaluate:async()=>({status:403,body:'private data'})},'owned-chat',persona.id)).rejects.toThrow('HTTP 403');
});

test('prompt capture restores the exact greeting and neutralizes all persona-name fallbacks without replacing literal names',()=>{
 const body=request();expect(capture.applyPersonaOverride(body,persona)).toBe(true);
 expect(body.chatMessages[0].message).toBe(greeting);
 expect(body.chatMessages[1]).toMatchObject({message:'Nick the shopkeeper',persona_id:persona.id});
 expect(body.profile).toEqual({id:'account-id',name:'{{user}}',user_name:'{{user}}',user_appearance:''});
 expect(body.personas).toEqual([{id:persona.id,name:'{{user}}',appearance:'',user_id:'account-id'}]);
 expect(body.profiles).toEqual([{id:persona.id,name:'{{user}}',appearance:'',type:'persona'}]);
 expect(body.forcedPromptGenerationCacheRefetch).toEqual({character:true,chat:true,profile:true});
 // Private-card fallback receives the restored raw greeting; source alternates stay literal.
 expect(data.collectGreetings({first_messages:['','Alternate with {{user}} and Nick']},body.chatMessages[0].message)).toEqual([greeting,'Alternate with {{user}} and Nick']);
});

test('changed request formats and unverified chats cannot silently pass through',()=>{
 for(const change of [(b:any)=>b.chat.id='other-chat',(b:any)=>b.chat.persona_id='Nick-persona',(b:any)=>delete b.profile,(b:any)=>delete b.chatMessages,(b:any)=>b.chatMessages[0].id=9,(b:any)=>b.chatMessages.push({id:3,is_bot:true,message:'Unexpected'})]){
  const body=request();change(body);expect(()=>capture.applyPersonaOverride(body,persona)).toThrow('protection');
 }
 for(const invalid of [null,{},[],{chat:{}}])expect(()=>capture.applyPersonaOverride(invalid,persona)).toThrow('protection');
 expect(()=>capture.applyPersonaOverride(request(),{...persona,name:'Nick'})).toThrow('protection');
 expect(()=>capture.applyPersonaOverride(request(),{...persona,captureChat:null})).toThrow('protection');
});
