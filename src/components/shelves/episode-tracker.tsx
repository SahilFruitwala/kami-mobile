import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useMarkSeason, useSeasonEpisodes, useShelfMutations, useShowSeasons } from '@/hooks/use-shelves';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import { sharedProgressNote } from '@/lib/shelf-sharing';

import { ShelfBar } from './shelf-bar';

/** On a shared shelf, clearing a season clears it for the others too, so ask first. */
function clearSeason(sharedShelf: string | undefined, season: string, clear: () => void) {
  if (!sharedShelf) return clear();
  Alert.alert(`Clear ${season} for everyone?`, sharedProgressNote(sharedShelf), [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Clear', style: 'destructive', onPress: clear },
  ]);
}

/**
 * Seasons with watched counts; expand one to tick episodes (TMDB numbering).
 * `sharedShelf`: the name of the shared shelf the series is on, if it is.
 */
export function EpisodeTracker({ id, sharedShelf }: { id: string; sharedShelf?: string }) {
  const theme = useTheme();
  const { data, isPending, error } = useShowSeasons(id, sharedShelf != null);
  const markSeason = useMarkSeason(id, sharedShelf != null);
  const [open, setOpen] = useState<number | null>(null);

  if (isPending) return <ActivityIndicator color={theme.textSecondary} style={styles.left} />;
  if (error) {
    return (
      <ThemedText type="small" themeColor="danger">
        {describeError(error)}
      </ThemedText>
    );
  }
  if (!data || data.seasons.length === 0) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        {data?.hasTmdb === false ? 'No TMDB match on this show, so there’s no episode list to track.' : 'TMDB lists no seasons for this show.'}
      </ThemedText>
    );
  }

  return (
    <View>
      {data.unmatched > 0 ? (
        <ThemedText type="caption" themeColor="textSecondary" style={styles.unmatched}>
          {data.unmatched} watched episode{data.unmatched === 1 ? '' : 's'} don’t match TMDB’s season numbering — they still count toward the
          total but won’t appear ticked below.
        </ThemedText>
      ) : null}
      {data.seasons.map((s) => {
        const expanded = open === s.season;
        const complete = s.episodeCount > 0 && s.watchedCount >= s.episodeCount;
        const mark = () => markSeason.mutate({ season: s.season, watched: !complete });
        return (
          <View key={s.season} style={[styles.season, { borderTopColor: theme.border }]}>
            <View style={styles.seasonHead}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => setOpen(expanded ? null : s.season)}
                style={styles.seasonToggle}>
                <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={16} color={theme.textSecondary} />
                <View style={styles.flex}>
                  <View style={styles.cardHead}>
                    <ThemedText type="smallBold" numberOfLines={1} style={styles.flex}>
                      {s.name}
                    </ThemedText>
                    <ThemedText type="caption" themeColor="textSecondary">
                      {s.watchedCount}/{s.episodeCount}
                    </ThemedText>
                  </View>
                  <ShelfBar pct={s.episodeCount ? (s.watchedCount / s.episodeCount) * 100 : 0} />
                </View>
              </Pressable>
              {s.episodeCount > 0 ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: complete, disabled: markSeason.isPending }}
                  accessibilityLabel={complete ? `Clear ${s.name}` : `Mark ${s.name} watched`}
                  disabled={markSeason.isPending}
                  hitSlop={8}
                  onPress={() => (complete ? clearSeason(sharedShelf, s.name, mark) : mark())}
                  style={[styles.box, { borderColor: complete ? theme.accent : theme.border, backgroundColor: complete ? theme.accent : theme.background }]}>
                  {complete ? <Ionicons name="checkmark" size={16} color={theme.onAccent} /> : null}
                </Pressable>
              ) : null}
            </View>
            {expanded ? <SeasonEpisodes id={id} season={s.season} name={s.name} sharedShelf={sharedShelf} /> : null}
          </View>
        );
      })}
    </View>
  );
}

function SeasonEpisodes({ id, season, name, sharedShelf }: { id: string; season: number; name: string; sharedShelf?: string }) {
  const theme = useTheme();
  const { data: episodes, isPending } = useSeasonEpisodes(id, season, sharedShelf != null);
  const { toggleEpisode, seasonWatched } = useShelfMutations(sharedShelf != null);

  if (isPending) return <ActivityIndicator color={theme.textSecondary} style={styles.left} />;
  if (!episodes?.length) {
    return (
      <ThemedText type="small" themeColor="textSecondary" style={styles.episodes}>
        TMDB lists no episodes for this season.
      </ThemedText>
    );
  }
  const all = episodes.every((e) => e.watched);
  const markAll = () => seasonWatched.mutate({ id, season, numbers: episodes.map((e) => e.number), watched: !all });

  return (
    <View style={styles.episodes}>
      <Pressable
        accessibilityRole="button"
        disabled={seasonWatched.isPending}
        onPress={() => (all ? clearSeason(sharedShelf, name, markAll) : markAll())}>
        <ThemedText type="small" style={[styles.seasonAll, { color: theme.accent }]}>
          {all ? 'Clear whole season' : 'Mark whole season watched'}
        </ThemedText>
      </Pressable>
      {episodes.map((e) => (
        <Pressable
          key={e.number}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: e.watched }}
          accessibilityLabel={`S${e.season}E${e.number} ${e.title}`}
          onPress={() => toggleEpisode.mutate({ id, season: e.season, number: e.number, watched: !e.watched })}
          style={styles.episode}>
          <View style={[styles.box, styles.smallBox, { borderColor: e.watched ? theme.accent : theme.border, backgroundColor: e.watched ? theme.accent : theme.background }]}>
            {e.watched ? <Ionicons name="checkmark" size={13} color={theme.onAccent} /> : null}
          </View>
          <ThemedText type="caption" themeColor="textSecondary" style={styles.epCode}>
            S{e.season}E{e.number}
          </ThemedText>
          <ThemedText type="small" numberOfLines={1} themeColor={e.watched ? 'textSecondary' : 'text'} style={styles.flex}>
            {e.title}
          </ThemedText>
          {e.airDate ? (
            <ThemedText type="caption" themeColor="textSecondary">
              {e.airDate.slice(0, 4)}
            </ThemedText>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  left: { alignSelf: 'flex-start' },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  unmatched: { marginBottom: Spacing.two },
  season: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: Spacing.two },
  seasonHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  seasonToggle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  seasonAll: { paddingVertical: Spacing.two, fontWeight: '600' },
  episodes: { paddingLeft: Spacing.four, paddingBottom: Spacing.one },
  episode: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 40 },
  epCode: { minWidth: 48 },
  box: { width: 24, height: 24, borderRadius: 4, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  smallBox: { width: 20, height: 20 },
});
