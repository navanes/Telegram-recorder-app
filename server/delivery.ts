import { ApiError } from './auth';
import { telegram } from './telegram';
import {recordingTitle, mediaExtension} from '../src/naming';

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export interface Channel { id: number; type: string; title?: string; username?: string }
export interface Member { status: string; can_post_messages?: boolean }

export function channelReference(value: unknown): string {
  if (typeof value !== 'string' || !/^(@[a-zA-Z][a-zA-Z0-9_]{4,31}|-100[0-9]{5,15})$/.test(value.trim())) {
    throw new ApiError(400, 'Enter a channel @username or its numeric -100… channel ID.');
  }
  return value.trim();
}
export function canPost(member: Member): boolean {
  return member.status === 'creator' || (member.status === 'administrator' && member.can_post_messages === true);
}
export async function authorizedChannel(token: string, reference: string, userId: number, fetcher: typeof fetch = fetch): Promise<Channel> {
  const channel = await telegram<Channel>(token,'getChat',{chat_id:channelReference(reference)},fetcher);
  if (channel.type !== 'channel' || !Number.isSafeInteger(channel.id)) throw new ApiError(400,'That destination is not a Telegram channel.');
  const bot = await telegram<{id:number}>(token,'getMe',{},fetcher);
  const [userMember,botMember] = await Promise.all([
    telegram<Member>(token,'getChatMember',{chat_id:channel.id,user_id:userId},fetcher),
    telegram<Member>(token,'getChatMember',{chat_id:channel.id,user_id:bot.id},fetcher),
  ]);
  if (!canPost(userMember)) throw new ApiError(403,'Only the channel owner or an administrator with Post Messages permission can publish here.');
  if (!canPost(botMember)) throw new ApiError(403,'Add @TeleVoiceRecorderBot to this channel as an administrator with Post Messages permission.');
  return channel;
}

export function validateMedia(file: File): void {
  if (!file.size) throw new ApiError(400,'The recording is empty.');
  if (file.size > MAX_FILE_BYTES) throw new ApiError(413,'Direct bot uploads are limited to 20 MiB. Download and attach this larger recording manually.');
  const mime = file.type.split(';')[0].toLowerCase();
  if (!['audio/wav','audio/x-wav','audio/webm','audio/mp4','audio/ogg','video/mp4','video/webm'].includes(mime)) {
    throw new ApiError(415,'This recording format is not supported for bot delivery. Download it instead.');
  }
}

export function safeFilename(file: File): string {
  const stem=recordingTitle(file.name).replace(/\.(wav|webm|m4a|mp4|ogg)$/i,'')||'edited-recording';
  return `${stem}.${mediaExtension(file.type)}`;
}

export function validateCaption(value: FormDataEntryValue|null): string {
  if(value===null)return '';
  if(typeof value!=='string')throw new ApiError(400,'Caption must be plain text.');
  const caption=value.replace(/\r\n?/g,'\n').trim();
  if([...caption].length>1024)throw new ApiError(400,'Caption must be 1,024 characters or fewer.');
  if(caption.includes('\u0000'))throw new ApiError(400,'Caption contains an unsupported character.');
  return caption;
}
