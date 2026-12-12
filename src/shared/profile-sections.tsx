import type { ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';

export function ProfileSections({ posts, children }: { posts?: ReactNode; children: ReactNode }) {
  if (!posts) return children;
  return (
    <Tabs defaultValue="posts" className="profile-sections">
      <TabsList aria-label="Profile sections" className="w-full">
        <TabsTrigger value="posts">Posts</TabsTrigger>
        <TabsTrigger value="about">About</TabsTrigger>
      </TabsList>
      <TabsContent value="posts">{posts}</TabsContent>
      <TabsContent value="about">{children}</TabsContent>
    </Tabs>
  );
}
