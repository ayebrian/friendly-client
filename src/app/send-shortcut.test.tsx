// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderFixtureApp } from './render-app.test-utils';
import { App } from './App';
import { maxPostLength } from '../domain/limits';

const input = (editor: HTMLElement, value: string) => {
  editor.textContent = value;
  fireEvent.input(editor);
};
/** `fireEvent` returns false when the handler cancelled the key, so no line break is typed. */
const press = (target: HTMLElement, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(target, { key: 'Enter', code: 'Enter', ...init });
const image = () => new File(['image'], 'photo.png', { type: 'image/png' });

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

describe('Ctrl+Enter sends from every editor', () => {
  it('publishes from Home with Ctrl+Enter while plain and Shift+Enter keep the line break', async () => {
    history.replaceState(null, '', '/community');
    const { fixture } = renderFixtureApp(<App />);
    const publish = vi.spyOn(fixture.gateway, 'publish');
    const editor = await screen.findByRole('textbox', { name: 'What is happening?' });
    input(editor, 'First line');
    expect(press(editor)).toBe(true);
    expect(press(editor, { shiftKey: true })).toBe(true);
    expect(press(editor, { ctrlKey: true, altKey: true })).toBe(true);
    expect(publish).not.toHaveBeenCalled();
    expect(press(editor, { ctrlKey: true })).toBe(false);
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
    expect(publish.mock.calls[0][0]).toBe('First line');
    await waitFor(() => expect(editor.textContent).toBe(''));
  });

  it('publishes from the Compose page with Cmd+Enter', async () => {
    history.replaceState(null, '', '/compose');
    const { fixture } = renderFixtureApp(<App />);
    const publish = vi.spyOn(fixture.gateway, 'publish');
    input(await screen.findByRole('textbox', { name: 'New post' }), 'From compose');
    expect(press(screen.getByRole('textbox', { name: 'New post' }), { metaKey: true })).toBe(false);
    await screen.findByRole('heading', { name: 'Thread' });
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish.mock.calls[0][0]).toBe('From compose');
  });

  it('sends a reply and saves an edit from the thread', async () => {
    const user = userEvent.setup();
    history.replaceState(null, '', '/post/10/fixture-post-10');
    const { fixture } = renderFixtureApp(<App />);
    const publish = vi.spyOn(fixture.gateway, 'publish');
    const editPost = vi.spyOn(fixture.gateway, 'editPost');
    await screen.findByText('Who is joining us?');
    const root = () => within(document.getElementById('post-10')!);
    await user.click(root().getByRole('button', { name: 'Reply' }));
    const reply = await screen.findByRole('textbox', { name: 'Reply to Alex' });
    input(reply, 'Count me in');
    expect(press(reply, { ctrlKey: true })).toBe(false);
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
    expect(publish.mock.calls[0][0]).toBe('Count me in');
    expect(publish.mock.calls[0][1]).toMatchObject({ id: 10 });
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Reply to Alex' })).toBeNull(),
    );

    await user.click(root().getByRole('button', { name: 'Post options' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const edit = await screen.findByRole('textbox', { name: 'Edit post' });
    input(edit, 'Count me in, see you there');
    expect(press(edit, { ctrlKey: true })).toBe(false);
    await waitFor(() => expect(editPost).toHaveBeenCalledTimes(1));
    expect(editPost.mock.calls[0][0]).toBe(10);
    expect(editPost.mock.calls[0][1]).toBe('Count me in, see you there');
  });
});

describe('Ctrl+Enter respects a blocked send button', () => {
  it('does nothing while the post is over the limit', async () => {
    history.replaceState(null, '', '/compose');
    const { fixture } = renderFixtureApp(<App />);
    const publish = vi.spyOn(fixture.gateway, 'publish');
    const editor = await screen.findByRole('textbox', { name: 'New post' });
    input(editor, 'a'.repeat(maxPostLength + 1));
    expect(screen.getByRole('button', { name: 'Post' }).hasAttribute('disabled')).toBe(true);
    // Cancelled anyway: a blocked shortcut must not type a stray line break.
    expect(press(editor, { ctrlKey: true })).toBe(false);
    input(editor, 'a'.repeat(maxPostLength));
    expect(screen.getByRole('button', { name: 'Post' }).hasAttribute('disabled')).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(publish).not.toHaveBeenCalled();
    expect(editor.textContent).toBe('a'.repeat(maxPostLength));
  });

  it('does nothing for a private post without recipients', async () => {
    const user = userEvent.setup();
    history.replaceState(null, '', '/community');
    const { fixture } = renderFixtureApp(<App />);
    const publish = vi.spyOn(fixture.gateway, 'publish');
    const editor = await screen.findByRole('textbox', { name: 'What is happening?' });
    input(editor, 'Only for friends');
    await user.click(screen.getByRole('button', { name: 'Private post' }));
    // Close the recipient picker without choosing anyone.
    const picker = within(await screen.findByRole('dialog'));
    expect(picker.getByRole('button', { name: 'Done' }).hasAttribute('disabled')).toBe(true);
    await user.click(picker.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const send = await screen.findByRole('button', { name: 'Post privately' });
    // Friends are loaded, so only the empty audience blocks the button.
    await screen.findByText('Choose at least one friend.');
    expect(send.hasAttribute('disabled')).toBe(true);
    expect(press(editor, { ctrlKey: true })).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(publish).not.toHaveBeenCalled();
    expect(editor.textContent).toBe('Only for friends');
  });

  it('sends once while media is still uploading', async () => {
    const user = userEvent.setup();
    history.replaceState(null, '', '/compose');
    const { fixture } = renderFixtureApp(<App />);
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => (finish = resolve));
    const uploadMedia = fixture.gateway.uploadMedia.bind(fixture.gateway);
    const upload = vi
      .spyOn(fixture.gateway, 'uploadMedia')
      .mockImplementation(async (file, signal) => {
        await gate;
        return uploadMedia(file, signal);
      });
    const publish = vi.spyOn(fixture.gateway, 'publish');
    const editor = await screen.findByRole('textbox', { name: 'New post' });
    input(editor, 'With a photo');
    await user.upload(screen.getByLabelText('Choose media files'), image());
    expect(press(editor, { ctrlKey: true })).toBe(false);
    await screen.findByRole('button', { name: 'Uploading…' });
    // The editor is read-only now, but the shortcut can still come from the toolbar.
    press(screen.getByRole('button', { name: 'Uploading…' }), { ctrlKey: true });
    press(editor, { metaKey: true });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(publish).not.toHaveBeenCalled();
    finish();
    await screen.findByRole('heading', { name: 'Thread' });
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('ignores Enter that confirms an IME composition', async () => {
    history.replaceState(null, '', '/compose');
    const { fixture } = renderFixtureApp(<App />);
    const publish = vi.spyOn(fixture.gateway, 'publish');
    const editor = await screen.findByRole('textbox', { name: 'New post' });
    input(editor, 'かな');
    expect(press(editor, { ctrlKey: true, isComposing: true })).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(publish).not.toHaveBeenCalled();
  });
});
