import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  clearAllScans,
  getPendingScans,
  getPersonStates,
  getAllScans,
  markError,
  markSynced,
  type PersonState,
} from '@/db/scans';
import { sendScan } from '@/lib/api';
import type { ScanRecord } from '@/lib/types';
import { loadConfig } from '@/store/config';
import { useFocusEffect } from 'expo-router';

function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HistoryScreen() {
  const [scans, setScans] = useState<ScanRecord[]>([]);
  const [people, setPeople] = useState<PersonState[]>([]);
  const [showPeople, setShowPeople] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(async () => {
    setScans(await getAllScans());
    setPeople(await getPersonStates());
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const syncNow = async () => {
    setSyncing(true);
    try {
      const cfg = await loadConfig();
      const pendings = await getPendingScans();
      for (const scan of pendings) {
        try {
          await sendScan(cfg.apiUrl, cfg.apiToken, {
            qr: scan.qrData,
            tipo: scan.direction,
            filtro: scan.filterId,
            filtroNombre: scan.filterName,
            fecha: scan.scannedAt,
          });
          await markSynced(scan.id);
        } catch {
          await markError(scan.id);
          break;
        }
      }
      await refresh();
    } finally {
      setSyncing(false);
    }
  };

  const wipe = async () => {
    await clearAllScans();
    await refresh();
  };

  const pendientes = scans.filter((s) => s.status !== 'sincronizado').length;
  const dentro = people.filter((p) => p.lastDirection === 'entrada').length;
  const fuera = people.length - dentro;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.toolbar}>
        <Text style={styles.title}>Historial</Text>
        <View style={styles.actions}>
          <Pressable
            style={[styles.btn, syncing && styles.btnDisabled]}
            onPress={() => void syncNow()}
            disabled={syncing}>
            <Text style={styles.btnText}>
              {syncing ? 'Sincronizando…' : `Sincronizar${pendientes ? ` (${pendientes})` : ''}`}
            </Text>
          </Pressable>
          <Pressable style={[styles.btn, styles.dangerBtn]} onPress={() => void wipe()}>
            <Text style={styles.btnText}>Borrar</Text>
          </Pressable>
        </View>
      </View>

      {/* Estado por persona */}
      <Pressable style={styles.peopleToggle} onPress={() => setShowPeople((v) => !v)}>
        <Text style={styles.peopleToggleText}>
          {showPeople ? '▾' : '▸'} Personas ({people.length}) · Dentro: {dentro} · Fuera:{' '}
          {fuera}
        </Text>
      </Pressable>
      {showPeople &&
        (people.length === 0 ? (
          <Text style={styles.emptySmall}>Aún no hay personas registradas.</Text>
        ) : (
          people.map((p) => (
            <View key={p.qrData} style={styles.personRow}>
              <View
                style={[
                  styles.badgeSm,
                  p.lastDirection === 'entrada' ? styles.badgeIn : styles.badgeOut,
                ]}>
                <Text style={styles.badgeText}>{p.lastDirection === 'entrada' ? 'DENTRO' : 'FUERA'}</Text>
              </View>
              <View style={styles.info}>
                <Text style={styles.qr} numberOfLines={1}>
                  {p.qrData}
                </Text>
                <Text style={styles.meta}>
                  Último: {p.lastDirection} · {formatTime(p.lastScannedAt)} · {p.total} escaneos
                </Text>
              </View>
            </View>
          ))
        ))}

      <FlatList
        data={scans}
        keyExtractor={(item) => String(item.id)}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void refresh()} />}
        ListEmptyComponent={
          <Text style={styles.empty}>
            Aún no hay escaneos. {'\n'}Escanea un QR desde la pestaña Escáner.
          </Text>
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <View
              style={[
                styles.badge,
                item.direction === 'entrada' ? styles.badgeIn : styles.badgeOut,
              ]}>
              <Text style={styles.badgeText}>
                {item.direction === 'entrada' ? 'ENT' : 'SAL'}
              </Text>
            </View>
            <View style={styles.info}>
              <Text style={styles.qr} numberOfLines={1}>
                {item.qrData}
              </Text>
              <Text style={styles.meta}>
                {item.filterName} · {formatTime(item.scannedAt)}
              </Text>
            </View>
            <StatusPill status={item.status} />
          </View>
        )}
      />
    </SafeAreaView>
  );
}

function StatusPill({ status }: { status: ScanRecord['status'] }) {
  const label =
    status === 'sincronizado' ? 'OK' : status === 'pendiente' ? 'Pendiente' : 'Reintentar';
  const color =
    status === 'sincronizado'
      ? '#10b981'
      : status === 'pendiente'
        ? '#f59e0b'
        : '#ef4444';
  return (
    <View style={[styles.pill, { borderColor: color }]}>
      <Text style={[styles.pillText, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b0b0b' },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    gap: 8,
  },
  title: { color: '#fff', fontSize: 22, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 8 },
  btn: {
    backgroundColor: '#208AEF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  btnDisabled: { opacity: 0.6 },
  dangerBtn: { backgroundColor: '#7f1d1d' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  empty: {
    color: '#8a8f98',
    textAlign: 'center',
    marginTop: 60,
    paddingHorizontal: 24,
    lineHeight: 22,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#2a2a2a',
  },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeSm: {
    minWidth: 44,
    height: 32,
    borderRadius: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeIn: { backgroundColor: '#10b981' },
  badgeOut: { backgroundColor: '#f59e0b' },
  badgeText: { color: '#fff', fontWeight: '900', fontSize: 12 },
  peopleToggle: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#15171a',
  },
  peopleToggleText: { color: '#dfe9f5', fontWeight: '700', fontSize: 14 },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#2a2a2a',
  },
  emptySmall: { color: '#8a8f98', paddingHorizontal: 16, paddingVertical: 10 },
  info: { flex: 1, gap: 2 },
  qr: { color: '#fff', fontSize: 15, fontWeight: '600' },
  meta: { color: '#8a8f98', fontSize: 12 },
  pill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: { fontSize: 12, fontWeight: '700' },
});
