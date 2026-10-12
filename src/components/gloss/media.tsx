import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { Type } from '@/constants/theme';
import type { ShelfCard, ShelfTab } from '@/lib/api/types';
import { dvdLook, giftLook, shelfBookLook, vhsLook } from '@/lib/gloss/palette';
import { VerticalText } from './shelf';

/**
 * The media shelves (web `gloss/media.tsx`): Movies are VHS tapes in rental sleeves, Series are DVD
 * keepcases (fatter box sets for long shows), Books are cloth spines, the Wishlist is wrapped gifts.
 */

export const MEDIA_SCALE = 0.7;
const GOLD = '#E8C66A';

/** Tallest spine per shelf, for the row height. */
export const MEDIA_ROW_HEIGHT: Record<ShelfTab, number> = {
  movie: Math.round(206 * MEDIA_SCALE),
  tv: Math.round(212 * MEDIA_SCALE),
  book: Math.round(250 * MEDIA_SCALE),
  wishlist: Math.round(220 * MEDIA_SCALE),
};

function look(tab: ShelfTab, item: ShelfCard) {
  if (tab === 'movie') return vhsLook(item.id, item.title);
  if (tab === 'tv') return dvdLook(item.id, item.title, item.totalEpisodes);
  if (tab === 'book') return shelfBookLook(item);
  return giftLook(item.id, item.title);
}

export function mediaSpineWidth(tab: ShelfTab, item: ShelfCard) {
  return Math.round(look(tab, item).width * MEDIA_SCALE);
}

export function MediaSpine({ tab, item }: { tab: ShelfTab; item: ShelfCard }) {
  if (tab === 'movie') return <VhsSpine item={item} />;
  if (tab === 'tv') return <DvdSpine item={item} />;
  if (tab === 'book') return <ShelfBookSpine item={item} />;
  return <GiftSpine item={item} />;
}

/** Red "watched / read / got it" sticker. */
function DoneSticker({ size = 12 }: { size?: number }) {
  return (
    <View style={[styles.sticker, { width: size, height: size, borderRadius: size / 2, backgroundColor: '#B8443A' }]}>
      <Ionicons name="checkmark" size={size * 0.7} color="#fff" />
    </View>
  );
}

function VhsSpine({ item }: { item: ShelfCard }) {
  const l = vhsLook(item.id, item.title);
  const width = Math.round(l.width * MEDIA_SCALE);
  const height = Math.round(l.height * MEDIA_SCALE);
  return (
    <View style={[styles.vhs, { width, height, backgroundColor: l.sleeve }, item.status === 'abandoned' && styles.dropped]}>
      <View style={styles.sheenL} />
      <View style={styles.sheenR} />
      <Text style={[styles.vhsYear, { color: l.ink }]}>{item.year ?? ' '}</Text>
      <View style={[styles.vhsBand, { backgroundColor: l.band }]} />
      {l.sticker ? (
        <View style={[styles.rental, { width: width - 8, height: width - 8, borderRadius: width, backgroundColor: l.stickerColor, transform: [{ rotate: `${(item.title.length % 5) * 7 - 14}deg` }] }]}>
          <Text numberOfLines={2} style={styles.rentalText}>
            {l.sticker}
          </Text>
        </View>
      ) : null}
      <View style={styles.flexCenter}>
        <VerticalText length={Math.round(height * (l.sticker ? 0.42 : 0.56))} thickness={width - 4}>
          <Text numberOfLines={1} style={[styles.vhsTitle, { color: l.ink, fontSize: l.titleSize * MEDIA_SCALE + 1 }]}>
            {item.title.toUpperCase()}
          </Text>
        </VerticalText>
      </View>
      <View style={[styles.vhsBand, { height: 4, backgroundColor: l.band }]} />
      <View style={[styles.vhsLogo, { borderColor: l.ink }]}>
        <Text style={[styles.vhsLogoText, { color: l.ink }]}>VHS</Text>
      </View>
      {item.status === 'done' ? (
        <View style={styles.cornerSticker}>
          <DoneSticker />
        </View>
      ) : null}
    </View>
  );
}

function DvdSpine({ item }: { item: ShelfCard }) {
  const l = dvdLook(item.id, item.title, item.totalEpisodes);
  const width = Math.round(l.width * MEDIA_SCALE);
  const height = Math.round(l.height * MEDIA_SCALE);
  const pct = item.totalEpisodes && item.totalEpisodes > 0 ? Math.min(1, (item.episodesWatched ?? 0) / item.totalEpisodes) : item.status === 'done' ? 1 : 0;
  return (
    <View style={[styles.dvd, { width, height, backgroundColor: l.case }, item.status === 'abandoned' && styles.dropped]}>
      <View style={styles.gloss} />
      <Text style={[styles.dvdLogo, { color: l.ink }]}>DVD</Text>
      <View style={styles.flexCenter}>
        <VerticalText length={Math.round(height * 0.66)} thickness={Math.max(10, width - 2)}>
          <Text numberOfLines={1} style={[styles.dvdTitle, { color: l.ink, fontSize: l.titleSize * MEDIA_SCALE + 1 }]}>
            {item.title}
          </Text>
        </VerticalText>
      </View>
      {l.discs > 1 ? (
        <View style={styles.discs}>
          {Array.from({ length: l.discs }).map((_, i) => (
            <View key={i} style={[styles.disc, { backgroundColor: i < Math.round(pct * l.discs) ? GOLD : 'rgba(255,255,255,0.25)' }]} />
          ))}
        </View>
      ) : null}
      {/* Episode progress runs up the spine like a fill line. */}
      {pct > 0 && pct < 1 ? <View style={[styles.fill, { height: `${pct * 100}%` }]} /> : null}
      {item.status === 'done' ? <DoneSticker size={Math.min(12, width - 4)} /> : null}
    </View>
  );
}

function ShelfBookSpine({ item }: { item: ShelfCard }) {
  const l = shelfBookLook(item);
  const width = Math.round(l.width * MEDIA_SCALE);
  const height = Math.round(l.height * MEDIA_SCALE);
  const pct = Math.min(100, Math.max(0, item.progressPercent ?? 0));
  return (
    <View style={[styles.book, { width, height, backgroundColor: l.color }, item.status === 'abandoned' && styles.dropped]}>
      <View style={[styles.band, { top: 7, backgroundColor: l.ink }]} />
      <View style={[styles.band, { bottom: 7, backgroundColor: l.ink }]} />
      <View style={styles.sheenL} />
      <View style={styles.sheenR} />
      <View style={styles.bookCol}>
        <View style={{ height: 8 }} />
        <VerticalText length={Math.round(height * 0.66)} thickness={width - 2}>
          <Text numberOfLines={1} style={[{ color: l.ink, fontFamily: l.italic ? Type.displayItalic : Type.display, fontSize: 10.5 }]}>
            {item.title}
          </Text>
        </VerticalText>
        {item.status === 'done' ? (
          <DoneSticker size={Math.min(12, width - 6)} />
        ) : (
          <Text numberOfLines={1} style={[styles.foot, { color: l.ink }]}>
            {width > 24 ? ((item.subtitle ?? '').split(/\s+/).pop()?.slice(0, 7).toUpperCase() ?? '') : ''}
          </Text>
        )}
      </View>
      {item.status === 'in_progress' && pct > 0 && pct < 100 ? <View style={[styles.fill, { height: `${pct}%` }]} /> : null}
    </View>
  );
}

function GiftSpine({ item }: { item: ShelfCard }) {
  const l = giftLook(item.id, item.title);
  const width = Math.round(l.width * MEDIA_SCALE);
  const height = Math.round(l.height * MEDIA_SCALE);
  return (
    <View style={[styles.book, { width, height, backgroundColor: l.paper }, item.status === 'done' && { opacity: 0.7 }]}>
      <View style={[styles.ribbonBand, { top: 12, backgroundColor: l.ribbon }]} />
      <View style={[styles.ribbonBand, { bottom: 12, backgroundColor: l.ribbon }]} />
      <View style={styles.sheenL} />
      <View style={styles.flexCenter}>
        <VerticalText length={height - 50} thickness={width - 2}>
          <Text numberOfLines={1} style={{ color: l.ink, fontFamily: Type.display, fontSize: 10.5 }}>
            {item.title}
          </Text>
        </VerticalText>
      </View>
      {item.status === 'done' ? (
        <View style={[styles.cornerSticker, { top: 22 }]}>
          <DoneSticker />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flexCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 0 },
  dropped: { opacity: 0.6 },
  sheenL: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 2, backgroundColor: 'rgba(255,255,255,0.14)' },
  sheenR: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 3, backgroundColor: 'rgba(0,0,0,0.2)' },
  sticker: { alignItems: 'center', justifyContent: 'center' },
  cornerSticker: { position: 'absolute', top: 20, right: 2 },
  vhs: { alignItems: 'center', overflow: 'hidden', paddingTop: 5, paddingBottom: 5, borderRadius: 2 },
  vhsYear: { fontFamily: Type.sansBold, fontSize: 6, opacity: 0.8, marginBottom: 3 },
  vhsBand: { alignSelf: 'stretch', height: 11 },
  rental: { marginTop: 3, alignItems: 'center', justifyContent: 'center', padding: 1 },
  rentalText: { fontFamily: Type.sansBold, fontSize: 3.6, color: '#1B1712', textAlign: 'center' },
  vhsTitle: { fontFamily: Type.sansBold, letterSpacing: 0.4 },
  vhsLogo: { marginTop: 4, borderWidth: 1, borderRadius: 2, paddingHorizontal: 2 },
  vhsLogoText: { fontFamily: Type.sansBold, fontSize: 6 },
  dvd: { alignItems: 'center', overflow: 'hidden', paddingVertical: 4, borderRadius: 3 },
  gloss: { position: 'absolute', top: 0, bottom: 0, left: '15%', width: '30%', backgroundColor: 'rgba(255,255,255,0.12)' },
  dvdLogo: { fontFamily: Type.sansBold, fontStyle: 'italic', fontSize: 5.5, letterSpacing: -0.2 },
  dvdTitle: { fontFamily: Type.sansSemiBold },
  discs: { flexDirection: 'row', gap: 2, marginBottom: 3 },
  disc: { width: 4, height: 4, borderRadius: 2 },
  fill: { position: 'absolute', bottom: 0, left: 0, width: 2, backgroundColor: GOLD },
  book: { overflow: 'hidden', borderTopLeftRadius: 2, borderTopRightRadius: 2, borderBottomLeftRadius: 1, borderBottomRightRadius: 1 },
  band: { position: 'absolute', left: 0, right: 0, height: 1.5, opacity: 0.35 },
  bookCol: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingTop: 14, paddingBottom: 13 },
  foot: { fontFamily: Type.sansSemiBold, fontSize: 5.5, letterSpacing: 0.6, opacity: 0.6 },
  ribbonBand: { position: 'absolute', left: 0, right: 0, height: 5 },
});
