import { supabase } from '@/lib/supabase'
import {miniSlidesEnabled} from './slide-release'
import { validateMiniVoice } from './voice'
import {miniVoiceEnabled} from './voice-release'
import type { MiniPost } from './data'
import {parseMiniDeck,miniDeckText,type MiniSlideEntry} from './slides'
import { miniSubjectFromTags, parseMiniHashtags } from './tags'

export async function currentMiniUser(): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser()
  return error ? null : data.user?.id ?? null
}

/**
 * Request immediate automated safety screening; publishing is never manually approved in HQ.
 * API is fail-closed if its release flag or classifier is unavailable.
 */
export class MiniSubmissionSavedError extends Error {
  readonly submissionId:string
  constructor(submissionId:string,message:string){super(message);this.name='MiniSubmissionSavedError';this.submissionId=submissionId;Object.setPrototypeOf(this,MiniSubmissionSavedError.prototype)}
}

export async function publishMiniSafely(target:'mini'|'request'|'comment',id:string, direct = false):Promise<void> {
  const {data:{session},error:sessionError}=await supabase.auth.getSession()
  if(sessionError||!session?.access_token)throw Error('Sign in to publish.')
  let response:Response
  try{
    response=await fetch('/api/minis/safety',{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+session.access_token},
      body:JSON.stringify({target,id}),
      cache:'no-store',
    })
  }catch{throw Error(direct ? 'Draft saved. Try posting again.' : 'Your submission is saved privately. Automatic safety checks are unavailable; retry later.')}
  const payload:unknown=await response.json().catch(()=>null)
  const result=payload&&typeof payload==='object'?payload as {error?:string;published?:boolean;message?:string}:null
  if(!response.ok)throw Error(result?.error||(direct ? 'Draft saved. Try posting again.' : 'Your submission is saved privately. Retry the automatic safety check.'))
  if(result?.published!==true)throw Error(result?.message||(direct ? 'Could not confirm posting. Check My Minis.' : 'Content did not pass the automatic safety check.'))
}

export async function miniIsVerifiedAdult(userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('mini_adult_signal_allowed', { p_user: userId })
  return !error && data === true
}

export type MiniTeacherPhotoProfile = {
  eligible: boolean
  isPublic: boolean
  username: string
  displayName: string
}
export type MiniPublicConsent = { accepted: boolean; username: string; displayName: string }

export async function getMiniTeacherPhotoProfile(): Promise<MiniTeacherPhotoProfile | null> {
  const {data,error} = await supabase.rpc('mini_my_teacher_photo_profile')
  if (error) throw Error('Unable to check teacher posting eligibility. Reload Explore to try again.')
  return data
}

export async function postMiniTeacherPhoto(id: string): Promise<void> {
  return publishMiniSafely('mini', id, true)
}

export async function uploadMiniTeacherPhoto(path: string, photo: File): Promise<void> {
  const storage = supabase.storage.from('mini-covers')
  const {error} = await storage.upload(path, photo, {
    contentType: photo.type, cacheControl: '60', upsert: false,
  })
  if (!error) return
  // A response can be lost after storage accepted the immutable upload.
  const {data:existing} = await storage.download(path)
  if (existing?.size === photo.size) {
    const [original, stored] = await Promise.all([photo.arrayBuffer(), existing.arrayBuffer()])
    const storedBytes = new Uint8Array(stored)
    if (new Uint8Array(original).every((byte, index) => byte === storedBytes[index])) return
  }
  throw Error('Draft saved. Reopen it to retry the photo upload.')
}

export async function submitMini({
  title, body, hashtags, photo, slides, voice, userId, challenge, requestId, direct, saveDraft = false, edit,
}: {
  title: string
  body: string
  hashtags: string
  photo?: File
  voice?: File | null
  slides?: MiniSlideEntry[]
  userId: string
  requestId?: string | null
  direct?: { id: string; consent: MiniPublicConsent | null }
  saveDraft?: boolean
  edit?: { id:string; revision:string; reuseCover:boolean; reuseVoice:boolean }
  challenge?: { question: string; options: string[]; correct: number; explanation: string } | null
}): Promise<string> {
  const cleanTitle = title.trim()
  if (requestId && !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(requestId)) throw Error('Invalid request link.')
  const cleanBody = body.trim()
  if (cleanTitle.length < 5 || cleanTitle.length > 100) throw Error('Use a title between 5 and 100 characters.')
  if (cleanBody.length < 40 || cleanBody.length > 3000) throw Error('Write a short, useful explanation of at least 40 characters.')
  const tags = parseMiniHashtags(hashtags)
  const subject = miniSubjectFromTags(tags)
  const question = challenge?.question.trim() || null
  const options = challenge ? challenge.options.map(option => option.trim()) : []
  const explanation = challenge?.explanation.trim() || null
  const correct = challenge?.correct ?? null
  if (challenge && (!question || question.length<10 || question.length>240 ||
    options.length<2 || options.length>4 || options.some(option=>option.length<1 || option.length>180) ||
    correct === null || !Number.isInteger(correct) || correct<0 || correct>=options.length ||
    !explanation || explanation.length<10 || explanation.length>500))
    throw Error('Complete the quick question, answer choices and explanation.')
  if(slides!==undefined&&!miniSlidesEnabled())throw Error('Slide publishing is not yet available.')
  const deck=slides===undefined?null:parseMiniDeck(slides)
  if(slides!==undefined&&!deck)throw Error('Invalid slides.')
  if(Boolean(photo||edit?.reuseCover)===Boolean(deck))throw Error('Choose photo or slides.')
  if(deck&&[cleanTitle,cleanBody,...tags,question??'',...options,explanation??'',miniDeckText(deck)].join('\n').length>5000)throw Error('Shorten the presentation or description.')
  const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as Record<string,string>)[photo?.type??'']
  if (photo && (!ext || photo.size > 5 * 1024 * 1024 || photo.size < 100))
    throw Error('Choose a JPG, PNG or WebP photo under 5 MB.')

  const verified = await currentMiniUser()
  if (!verified || verified !== userId) throw Error('Sign in to submit your Mini Lesson.')

  if (direct) {
    if (saveDraft||edit||!photo || !ext || deck || voice || requestId) throw Error('Direct posting requires one photo.')
    const {error:saveError} = await supabase.rpc('mini_save_teacher_photo', {
      p_id: direct.id, p_title: cleanTitle, p_body: cleanBody, p_subject: subject, p_tags: tags,
      p_question: question, p_options: options, p_correct: correct, p_explanation: explanation,
      p_extension: ext, p_consent: direct.consent,
    })
    if (saveError) throw Error(saveError.code === '23505' ? 'That username or draft is already in use.' : saveError.message)
    try {
      await uploadMiniTeacherPhoto(verified+'/'+direct.id+'.'+ext, photo)
      await postMiniTeacherPhoto(direct.id)
    } catch (error) {
      throw new MiniSubmissionSavedError(direct.id, error instanceof Error ? error.message : 'Draft saved. Try posting again.')
    }
    return direct.id
  }

  const { data: canSubmit, error: eligibilityError } =
    await supabase.rpc('mini_creator_can_submit', { p_user: verified })
  if (eligibilityError || canSubmit !== true)
    throw Error('Public creators need an opted-in profile and independent age eligibility. Check your public profile settings.')

  let existing:{cover_path:string|null;audio_path:string|null}|null=null
  if(edit){
    const {data,error}=await supabase.from('mini_lessons').select('cover_path,audio_path').eq('id',edit.id).eq('creator_id',verified).eq('updated_at',edit.revision).is('publication_method',null).in('status',['draft','pending']).maybeSingle()
    if(error||!data)throw Error('The private draft changed. Reopen it before saving.')
    existing=data
    if(edit.reuseCover&&!existing?.cover_path||edit.reuseVoice&&!existing?.audio_path)throw Error('The existing media is unavailable.')
  }
  if((voice||edit?.reuseVoice)&&!miniVoiceEnabled())throw Error('Voice publishing is not yet available.')
  if(voice)validateMiniVoice(new Uint8Array(await voice.arrayBuffer()))
  const coverPath=edit?.reuseCover?existing?.cover_path??null:photo?userId+'/'+crypto.randomUUID()+'.'+ext:null
  const newCover=photo&&!edit?.reuseCover?coverPath:null
  if (photo && newCover && coverPath) {
    const { error: uploadError } = await supabase.storage.from('mini-covers')
      .upload(coverPath, photo, { contentType: photo.type, cacheControl: '3600', upsert: false })
    if (uploadError) throw Error('Unable to upload this image. Please try again.')
  }

  const audioPath=edit?.reuseVoice?existing?.audio_path??null:voice?userId+'/'+crypto.randomUUID()+'.wav':null
  const newAudio=voice&&!edit?.reuseVoice?audioPath:null
  if(voice&&newAudio){
    const {error:voiceError}=await supabase.storage.from('mini-voice').upload(newAudio,voice,{contentType:'audio/wav',cacheControl:'900',upsert:false})
    if(voiceError){if(newCover&&coverPath)await supabase.storage.from('mini-covers').remove([coverPath]);throw Error('Could not upload voice. Try again.')}
  }
  const content={title:cleanTitle,body:cleanBody,subject,tags,quiz_question:question,quiz_options:options,quiz_correct:correct,quiz_explanation:explanation,cover_path:coverPath}
  const {data:submitted,error:publishError}=edit
    ?await supabase.rpc('mini_update_pro_draft',{p_id:edit.id,p_revision:edit.revision,p_content:{...content,slide_deck:slides??null,audio_path:audioPath},p_submit:!saveDraft})
    :await supabase.from('mini_lessons').insert({creator_id:userId,...content,...(slides?{slide_deck:slides}:{}),...(audioPath?{audio_path:audioPath}:{}),status: 'pending',...(saveDraft?{status:'draft'}:{}),request_id: requestId ?? null}).select('id').single()

  if (publishError || !submitted?.id) {
    // Best-effort rollback of an unused, private file; the DB stays fail-closed.
    if(newCover&&coverPath)await supabase.storage.from('mini-covers').remove([coverPath])
    if(newAudio)await supabase.storage.from('mini-voice').remove([newAudio])
    throw Error(edit?'The private draft changed or could not be saved. Reopen it before retrying.':'The Mini could not be submitted. Your profile may need additional verification.')
  }
  if(saveDraft)return submitted.id as string
  try {await publishMiniSafely('mini',submitted.id as string)}
  catch(error){throw new MiniSubmissionSavedError(submitted.id as string,error instanceof Error?error.message:'Saved privately. Check publication status.')}
  return submitted.id as string
}

export async function changeMiniInteraction(id: string, userId: string, kind: 'like' | 'save', on: boolean) {
  const verified = await currentMiniUser()
  if (!verified || verified !== userId) throw Error('Sign in to interact with Minis.')
  const result = on
    ? await supabase.from('mini_interactions').insert({ mini_id: id, user_id: verified, kind })
    : await supabase.from('mini_interactions').delete().eq('mini_id',id).eq('user_id',verified).eq('kind',kind)
  if (result.error && !(on && result.error.code === '23505')) throw Error('Could not update this Mini.')
}

export async function changeMiniFollow(creatorId: string, userId: string, on: boolean) {
  const verified = await currentMiniUser()
  if (!verified || verified !== userId) throw Error('Sign in to follow creators.')
  if (verified === creatorId) throw Error('You cannot follow your own profile.')
  const result = on
    ? await supabase.from('global_profile_follows').insert({ follower_id: verified, followed_id: creatorId })
    : await supabase.from('global_profile_follows').delete().eq('follower_id',verified).eq('followed_id',creatorId)
  if (result.error && !(on && result.error.code === '23505')) throw Error('Unable to update this follow.')
}

export async function addMiniComment(id: string, userId: string, body: string) {
  const verified = await currentMiniUser()
  if (!verified || verified !== userId) throw Error('Sign in to post a comment.')
  if (body.trim().length < 2 || body.trim().length > 500) throw Error('Comments must be between 2 and 500 characters.')
  const { data, error } = await supabase.from('mini_comments')
    .insert({ mini_id: id, author_id: verified, body: body.trim(), status: 'pending' })
    .select('id').single()
  if (error || !data?.id) throw Error('The comment could not be submitted.')
  await publishMiniSafely('comment',data.id as string)
}

export async function reportMini(id: string, userId: string, reason: string) {
  const verified = await currentMiniUser()
  if (!verified || verified !== userId) throw Error('Sign in to report content.')
  const allowed = ['incorrect','unsafe','spam','copyright','other']
  if (!allowed.includes(reason)) throw Error('Choose a valid reason.')
  const { error } = await supabase.from('mini_reports')
    .insert({ mini_id: id, reporter_id: verified, reason })
  if (error && error.code !== '23505') throw Error('Unable to submit report.')
}

export async function recordMiniLearningSignal(
  mini: MiniPost, userId: string, signal: 'understood' | 'not_interested',
) {
  const verified = await currentMiniUser()
  if (!verified || verified !== userId) throw Error('Sign in to save learning feedback.')
  if (!(await miniIsVerifiedAdult(verified))) throw Error('Learning preference tracking is available only for verified adults.')
  const day = new Date().toISOString().slice(0,10)
  const { error } = await supabase.from('mini_learning_signals')
    .insert({ user_id: verified, mini_id: mini.id, signal, occurred_on: day })
  if (error && error.code !== '23505') throw Error('Unable to record that feedback.')
}

/** Owner-only withdrawal returns a general Mini to its canonical private draft. */
export async function unpublishProMini(id:string,userId:string,revision:string):Promise<void>{
  if(await currentMiniUser()!==userId)throw Error('Sign in again.')
  const {data,error}=await supabase.rpc('mini_unpublish_pro',{p_id:id,p_revision:revision})
  if(error||data!==true)throw Error('The Mini changed or could not be unpublished. Reload My Minis.')
}
