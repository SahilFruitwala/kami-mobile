import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';

import { describeError } from '@/lib/api/errors';
import { blockAt, cancelPhoneAudio, makePhoneAudio, phoneAudio, phoneAudioSupported, textKey, usePhoneAudio } from '@/lib/narration/phone';
import { load, pause, useNarrationStore, type NarrationTrack } from '@/lib/narration/player';
import { usePrefs } from '@/lib/prefs';

/** Listening to one article in the phone's own voice. `text` is the `textKey` of what the reader shows. */
export function usePhoneVoice(track: NarrationTrack, text: string | null) {
  const id = track.articleId;
  const voice = usePrefs((s) => s.prefs.ttsVoice);
  const saved = usePhoneAudio((s) => s.audios.find((a) => a.articleId === id));
  const progress = usePhoneAudio((s) => (s.making?.articleId === id ? s.making.progress : null));
  // Audio of an older text would mark the wrong paragraphs.
  const audio = saved && saved.textKey === text ? saved : null;
  /** The block being read, while it plays. */
  const speaking = useNarrationStore((s) => (audio && s.playing && s.source === 'phone' && s.articleId === id && s.version === audio.createdAt ? blockAt(audio.starts, s.time) : null));

  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  /** Make the audio, then play it if the reader is still open and nothing else started meanwhile. */
  const make = async (blocks: readonly string[], from: number) => {
    if (!blocks.length) return;
    pause();
    try {
      const made = await makePhoneAudio({ articleId: id, blocks, voice, from });
      if (made && open.current && !useNarrationStore.getState().playing) await load(track, made, 'phone');
    } catch (e) {
      Alert.alert('Could not make the audio', describeError(e, 'Try another voice in Settings.'));
    }
  };

  return {
    supported: phoneAudioSupported,
    audio,
    /** 0–1 while the audio is being made, else null. */
    progress,
    /** The voice picked in Settings is not the one this audio has. */
    otherVoice: audio !== null && audio.voice !== voice,
    speaking,
    /** Carry on with the audio there is, or make it, starting at the block on screen. */
    listen: async (blocks: readonly string[], from: number) => {
      const ready = phoneAudio(id);
      if (ready && ready.textKey === textKey(blocks)) await load(track, ready, 'phone');
      else await make(blocks, from);
    },
    /** Make it again in the voice picked in Settings, keeping the place. */
    remake: (blocks: readonly string[]) => make(blocks, audio ? blockAt(audio.starts, audio.positionSeconds) : 0),
    cancel: cancelPhoneAudio,
  };
}

export type PhoneVoiceHandle = ReturnType<typeof usePhoneVoice>;
