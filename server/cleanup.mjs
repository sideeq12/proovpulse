import { createClient } from '@supabase/supabase-js';
export async function cleanupEphemeralRecords(env,factory=createClient){
 if(!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY||!env.PROOVPULSE_DATA_NAMESPACE)return;
 const client=factory(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const {error}=await client.from('proovpulse_records').delete().eq('namespace',env.PROOVPULSE_DATA_NAMESPACE).or('key.like.auth-flows/%,key.like.uploads/%').lt('value->>expiresAt',new Date().toISOString());
 if(error)throw new Error('Temporary record cleanup failed');
}
