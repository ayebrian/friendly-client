import type {
  ActivityPage,
  Authorization,
  Person,
  Thread,
  FileDescriptor,
  ProfileInput,
  PersonDetails,
  DiscoveryPerson,
  Page,
  Post,
  ReplyBranch,
  RichEntities,
} from './models';

/** Transport boundary. Features know this contract, not HTTP or wire formats. */
export interface FriendlyGateway {
  sendLoginCode(email: string, signal?: AbortSignal): Promise<void>;
  login(email: string, code: string, signal?: AbortSignal): Promise<Authorization>;
  register(input: ProfileInput, signal?: AbortSignal): Promise<Authorization>;
  logout(signal?: AbortSignal): Promise<void>;
  profile(signal?: AbortSignal): Promise<Person>;
  person(id: number, accessHash: string, signal?: AbortSignal): Promise<PersonDetails>;
  editProfile(input: ProfileInput, signal?: AbortSignal): Promise<void>;
  uploadAvatar(file: File, preupload: boolean, signal?: AbortSignal): Promise<FileDescriptor>;
  uploadMedia(file: File, signal?: AbortSignal): Promise<FileDescriptor>;
  fileUrl(file: FileDescriptor): string;
  /** Extra Markdown characters for private mentions and the longest possible pending file URLs. */
  postOverhead(recipientCount: number, pendingUploads: number): number;
  friends(signal?: AbortSignal): Promise<Person[]>;
  discover(signal?: AbortSignal): Promise<DiscoveryPerson[]>;
  requestFriend(id: number, accessHash: string, signal?: AbortSignal): Promise<void>;
  declineFriend(id: number, accessHash: string, signal?: AbortSignal): Promise<void>;
  invitation(force: boolean, signal?: AbortSignal): Promise<string>;
  acceptInvitation(token: string, signal?: AbortSignal): Promise<'Success' | 'FriendTokenExpired'>;
  linkEmail(email: string, signal?: AbortSignal): Promise<void>;
  confirmEmail(code: string, signal?: AbortSignal): Promise<void>;
  unlinkEmail(signal?: AbortSignal): Promise<void>;
  registerPush(token: string, signal?: AbortSignal): Promise<void>;
  posts(cursor: string | null, signal?: AbortSignal): Promise<Page<Post>>;
  postsByAuthor(
    author: FileDescriptor,
    cursor: string | null,
    signal?: AbortSignal,
  ): Promise<Page<Post>>;
  publish(
    text: string,
    replyTo?: FileDescriptor,
    signal?: AbortSignal,
    privateRecipients?: readonly number[],
  ): Promise<FileDescriptor>;
  editPost(id: number, text: string, signal?: AbortSignal, entities?: RichEntities): Promise<void>;
  deletePost(id: number, signal?: AbortSignal): Promise<void>;
  /** Shares someone else's public root post with the user's friends, or takes the share back. */
  sharePost(post: FileDescriptor, shared: boolean, signal?: AbortSignal): Promise<void>;
  activityPage(cursor: string | null, signal?: AbortSignal): Promise<ActivityPage>;
  readActivity(id: number, signal?: AbortSignal): Promise<void>;
  readThread(id: number, accessHash: string, signal?: AbortSignal): Promise<void>;
  thread(id: number, accessHash: string, signal?: AbortSignal): Promise<Thread>;
  replies(
    id: number,
    accessHash: string,
    cursor: string | null,
    signal?: AbortSignal,
  ): Promise<Page<ReplyBranch>>;
}
