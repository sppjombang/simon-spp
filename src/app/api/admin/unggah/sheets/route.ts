import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import {
  fetchGoogleSheetXlsxBuffer,
  GoogleSheetFetchError,
} from '@/lib/google-sheets-auto-sync';
import {
  formatWaktuWib,
  pingAppsScriptBridge,
  pullMatrixFromAppsScript,
  pushAllBerkasToSheets,
} from '@/lib/google-sheets-bridge';
import {
  parseAppsScriptWebAppUrl,
  parseGoogleSheetsUrl,
} from '@/lib/google-sheets-url';
import { buildShellMeta, loadServerState, saveConfigOnly, saveServerState } from '@/lib/server-store';
import type { GoogleSheetConfig } from '@/types/simon';

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const state = await loadServerState({ includeSnapshots: false });
  return NextResponse.json(
    {
      ok: true,
      googleSheet: state.config.googleSheet ?? null,
      laporanSyncTerakhir: state.config.laporanSyncTerakhir ?? null,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PUT(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      clear?: boolean;
      mode?: 'ONE_WAY_URL' | 'TWO_WAY_APPS_SCRIPT';
      url?: string;
      appsScriptUrl?: string;
      bridgeToken?: string;
      autoPushKelola?: boolean;
      autoSyncEnabled?: boolean;
      autoSyncIntervalMinutes?: number;
      namaSheet?: string;
    } | null;

    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, message: 'Payload konfigurasi Google Sheets tidak valid.' },
        { status: 400 }
      );
    }

    const state = await loadServerState({ includeSnapshots: false });
    const prevConfig = state.config.googleSheet;
    const namaSheet =
      typeof body.namaSheet === 'string' ? body.namaSheet.trim().slice(0, 120) : '';
    const autoSyncEnabled =
      typeof body.autoSyncEnabled === 'boolean'
        ? body.autoSyncEnabled
        : Boolean(prevConfig?.autoSyncEnabled);
    const rawInterval = Number(body.autoSyncIntervalMinutes);
    const autoSyncIntervalMinutes =
      Number.isFinite(rawInterval) && rawInterval >= 1
        ? Math.min(1440, Math.round(rawInterval))
        : prevConfig?.autoSyncIntervalMinutes ?? 15;

      if (body.clear === true) {
      const nextConfig = { ...state.config };
      delete nextConfig.googleSheet;
      await saveConfigOnly(nextConfig);
      return NextResponse.json(
        { ok: true, googleSheet: null, shellMeta: buildShellMeta({ ...state, config: nextConfig }) },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const mode = body.mode === 'TWO_WAY_APPS_SCRIPT' ? 'TWO_WAY_APPS_SCRIPT' : 'ONE_WAY_URL';

    if (mode === 'TWO_WAY_APPS_SCRIPT') {
      const rawScriptUrl =
        typeof body.appsScriptUrl === 'string' ? body.appsScriptUrl.trim() : '';
      const rawToken =
        typeof body.bridgeToken === 'string'
          ? body.bridgeToken.trim().slice(0, 160)
          : prevConfig?.bridgeToken || '';

      if (!rawScriptUrl) {
        const nextConfig = { ...state.config };
        delete nextConfig.googleSheet;
        await saveConfigOnly(nextConfig);
        return NextResponse.json(
          { ok: true, googleSheet: null, shellMeta: buildShellMeta({ ...state, config: nextConfig }) },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const parsedScript = parseAppsScriptWebAppUrl(rawScriptUrl);
      if (!parsedScript.ok) {
        return NextResponse.json(
          { ok: false, message: parsedScript.message },
          { status: 400 }
        );
      }

      if (rawToken.length < 8) {
        return NextResponse.json(
          {
            ok: false,
            message:
              'Token rahasia bridge wajib diisi minimal 8 karakter agar koneksi 2 arah aman.',
          },
          { status: 400 }
        );
      }

      const nextGoogleSheet: GoogleSheetConfig = {
        url: prevConfig?.url || '',
        namaSheet,
        mode: 'TWO_WAY_APPS_SCRIPT',
        appsScriptUrl: parsedScript.data.cleanedUrl,
        bridgeToken: rawToken,
        autoPushKelola: body.autoPushKelola !== false,
        autoSyncEnabled,
        autoSyncIntervalMinutes,
        ...(prevConfig?.lastAutoSyncAtISO
          ? { lastAutoSyncAtISO: prevConfig.lastAutoSyncAtISO }
          : {}),
        ...(prevConfig?.lastSyncedContentHash
          ? { lastSyncedContentHash: prevConfig.lastSyncedContentHash }
          : {}),
        ...(prevConfig?.appsScriptUrl === parsedScript.data.cleanedUrl &&
        prevConfig.terakhirTarik
          ? { terakhirTarik: prevConfig.terakhirTarik }
          : {}),
        ...(prevConfig?.appsScriptUrl === parsedScript.data.cleanedUrl &&
        prevConfig.terakhirKirim
          ? { terakhirKirim: prevConfig.terakhirKirim }
          : {}),
        ...(prevConfig?.appsScriptUrl === parsedScript.data.cleanedUrl &&
        prevConfig.statusSinkronTerakhir
          ? { statusSinkronTerakhir: prevConfig.statusSinkronTerakhir }
          : {}),
      };

      const nextConfig = {
        ...state.config,
        googleSheet: nextGoogleSheet,
      };
      await saveConfigOnly(nextConfig);

      return NextResponse.json(
        {
          ok: true,
          googleSheet: nextGoogleSheet,
          shellMeta: buildShellMeta({ ...state, config: nextConfig }),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const url = typeof body.url === 'string' ? body.url.trim() : '';
    if (!url) {
      const nextConfig = { ...state.config };
      delete nextConfig.googleSheet;
      await saveConfigOnly(nextConfig);
      return NextResponse.json(
        { ok: true, googleSheet: null, shellMeta: buildShellMeta({ ...state, config: nextConfig }) },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const parsed = parseGoogleSheetsUrl(url);
    if (!parsed.ok) {
      return NextResponse.json({ ok: false, message: parsed.message }, { status: 400 });
    }

    const nextGoogleSheet: GoogleSheetConfig = {
      ...(prevConfig?.appsScriptUrl ? { appsScriptUrl: prevConfig.appsScriptUrl } : {}),
      ...(prevConfig?.bridgeToken ? { bridgeToken: prevConfig.bridgeToken } : {}),
      ...(typeof prevConfig?.autoPushKelola === 'boolean'
        ? { autoPushKelola: prevConfig.autoPushKelola }
        : {}),
      url: parsed.data.cleanedUrl,
      namaSheet,
      mode: 'ONE_WAY_URL',
      autoSyncEnabled,
      autoSyncIntervalMinutes,
      ...(prevConfig?.lastAutoSyncAtISO
        ? { lastAutoSyncAtISO: prevConfig.lastAutoSyncAtISO }
        : {}),
      ...(prevConfig?.url === parsed.data.cleanedUrl && prevConfig?.lastSyncedContentHash
        ? { lastSyncedContentHash: prevConfig.lastSyncedContentHash }
        : {}),
      ...(prevConfig?.url === parsed.data.cleanedUrl && prevConfig.terakhirTarik
        ? { terakhirTarik: prevConfig.terakhirTarik }
        : {}),
    };

    const nextConfig = {
      ...state.config,
      googleSheet: nextGoogleSheet,
    };
    await saveConfigOnly(nextConfig);

    return NextResponse.json(
      {
        ok: true,
        googleSheet: nextGoogleSheet,
        shellMeta: buildShellMeta({ ...state, config: nextConfig }),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Gagal menyimpan konfigurasi Google Sheets.',
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      action?: 'ping' | 'pull' | 'push_all';
      mode?: 'ONE_WAY_URL' | 'TWO_WAY_APPS_SCRIPT';
      url?: string;
      appsScriptUrl?: string;
      bridgeToken?: string;
      autoPushKelola?: boolean;
      autoSyncEnabled?: boolean;
      autoSyncIntervalMinutes?: number;
      namaSheet?: string;
      simpanLink?: boolean;
    } | null;

    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, message: 'Payload permintaan Google Sheets tidak valid.' },
        { status: 400 }
      );
    }

    if (
      body.action === 'ping' ||
      body.action === 'pull' ||
      body.action === 'push_all' ||
      body.mode === 'TWO_WAY_APPS_SCRIPT'
    ) {
      const action = body.action || 'pull';
      const state = await loadServerState({ includeSnapshots: false });
      const prevCfg = state.config.googleSheet;

      const rawScriptUrl =
        typeof body.appsScriptUrl === 'string' && body.appsScriptUrl.trim()
          ? body.appsScriptUrl.trim()
          : prevCfg?.appsScriptUrl || '';
      const rawToken =
        typeof body.bridgeToken === 'string' && body.bridgeToken.trim()
          ? body.bridgeToken.trim().slice(0, 160)
          : prevCfg?.bridgeToken || '';
      const namaSheet =
        typeof body.namaSheet === 'string'
          ? body.namaSheet.trim().slice(0, 120)
          : prevCfg?.namaSheet || '';

      const parsedScript = parseAppsScriptWebAppUrl(rawScriptUrl);
      if (!parsedScript.ok) {
        return NextResponse.json(
          { ok: false, message: parsedScript.message },
          { status: 400 }
        );
      }
      if (rawToken.length < 8) {
        return NextResponse.json(
          {
            ok: false,
            message: 'Token rahasia bridge minimal 8 karakter wajib diisi.',
          },
          { status: 400 }
        );
      }

      const bridgeCreds = {
        appsScriptUrl: parsedScript.data.cleanedUrl,
        bridgeToken: rawToken,
        namaSheet,
      };

      if (action === 'ping') {
        const resPing = await pingAppsScriptBridge(bridgeCreds);
        if (!resPing.ok) {
          return NextResponse.json(
            { ok: false, message: resPing.message },
            { status: resPing.status || 502 }
          );
        }
        return NextResponse.json(
          {
            ok: true,
            spreadsheetName: resPing.spreadsheetName,
            sheetName: resPing.sheetName,
            sheetNames: resPing.sheetNames,
            totalRows: resPing.totalRows,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      if (action === 'pull') {
        const resPull = await pullMatrixFromAppsScript(bridgeCreds);
        if (!resPull.ok) {
          return NextResponse.json(
            { ok: false, message: resPull.message },
            { status: resPull.status || 502 }
          );
        }

        const syncedAt = formatWaktuWib(new Date());
        let savedCfg: GoogleSheetConfig | undefined = prevCfg;

        if (body.simpanLink !== false) {
          savedCfg = {
            url: prevCfg?.url || '',
            namaSheet: namaSheet || resPull.sheetName,
            mode: 'TWO_WAY_APPS_SCRIPT',
            appsScriptUrl: parsedScript.data.cleanedUrl,
            bridgeToken: rawToken,
            autoPushKelola:
              typeof body.autoPushKelola === 'boolean'
                ? body.autoPushKelola
                : prevCfg?.autoPushKelola !== false,
            autoSyncEnabled:
              typeof body.autoSyncEnabled === 'boolean'
                ? body.autoSyncEnabled
                : Boolean(prevCfg?.autoSyncEnabled),
            autoSyncIntervalMinutes:
              typeof body.autoSyncIntervalMinutes === 'number' &&
              Number.isFinite(body.autoSyncIntervalMinutes)
                ? Math.min(1440, Math.max(1, Math.round(body.autoSyncIntervalMinutes)))
                : prevCfg?.autoSyncIntervalMinutes ?? 15,
            ...(prevCfg?.lastAutoSyncAtISO
              ? { lastAutoSyncAtISO: prevCfg.lastAutoSyncAtISO }
              : {}),
            ...(prevCfg?.lastSyncedContentHash
              ? { lastSyncedContentHash: prevCfg.lastSyncedContentHash }
              : {}),
            terakhirTarik: syncedAt,
            ...(prevCfg?.terakhirKirim ? { terakhirKirim: prevCfg.terakhirKirim } : {}),
            statusSinkronTerakhir: `Tarik pratinjau dari "${resPull.sheetName}" (${syncedAt})`,
          };
          await saveConfigOnly({
            ...state.config,
            googleSheet: savedCfg,
          });
        }

        return NextResponse.json(
          {
            ok: true,
            spreadsheetName: resPull.spreadsheetName,
            sheetName: resPull.sheetName,
            sheetNames: resPull.sheetNames,
            matrix: resPull.matrix,
            syncedAt,
            googleSheet: savedCfg ?? null,
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const resPush = await pushAllBerkasToSheets(bridgeCreds, state.daftarBerkas);
      const syncedAt = formatWaktuWib(new Date());

      if (!resPush.ok) {
        if (prevCfg && prevCfg.mode === 'TWO_WAY_APPS_SCRIPT') {
          await saveServerState(
            {
              config: {
                ...state.config,
                googleSheet: {
                  ...prevCfg,
                  statusSinkronTerakhir: `Gagal kirim massal: ${resPush.message} (${syncedAt})`,
                },
              },
              daftarBerkas: state.daftarBerkas,
              riwayatUnggahan: state.riwayatUnggahan,
            },
            { skipSnapshots: true }
          );
        }
        return NextResponse.json(
          { ok: false, message: resPush.message },
          { status: resPush.status || 502 }
        );
      }

      const nextGoogleSheet: GoogleSheetConfig = {
        url: prevCfg?.url || '',
        namaSheet,
        mode: 'TWO_WAY_APPS_SCRIPT',
        appsScriptUrl: parsedScript.data.cleanedUrl,
        bridgeToken: rawToken,
        autoPushKelola:
          typeof body.autoPushKelola === 'boolean'
            ? body.autoPushKelola
            : prevCfg?.autoPushKelola !== false,
        ...(prevCfg?.terakhirTarik ? { terakhirTarik: prevCfg.terakhirTarik } : {}),
        terakhirKirim: syncedAt,
        statusSinkronTerakhir: `Terkirim: ${resPush.updated} diperbarui, ${resPush.inserted} ditambah (${syncedAt})`,
      };

      await saveServerState(
        {
          config: {
            ...state.config,
            googleSheet: nextGoogleSheet,
          },
          daftarBerkas: state.daftarBerkas,
          riwayatUnggahan: state.riwayatUnggahan,
        },
        { skipSnapshots: true }
      );

      return NextResponse.json(
        {
          ok: true,
          totalSent: resPush.totalSent,
          updated: resPush.updated,
          inserted: resPush.inserted,
          skippedFormulas: resPush.skippedFormulas,
          syncedAt,
          googleSheet: nextGoogleSheet,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const namaSheet = String(body.namaSheet || '').trim().slice(0, 120);
    let fetched;
    try {
      fetched = await fetchGoogleSheetXlsxBuffer(typeof body.url === 'string' ? body.url : '');
    } catch (fetchErr) {
      if (fetchErr instanceof GoogleSheetFetchError) {
        return NextResponse.json(
          {
            ok: false,
            ...(fetchErr.code ? { code: fetchErr.code } : {}),
            message: fetchErr.message,
          },
          { status: fetchErr.status }
        );
      }
      throw fetchErr;
    }

    const { buffer: buf, displayFileName, cleanedUrl, terakhirTarik } = fetched;

    if (body.simpanLink !== false) {
      const state = await loadServerState({ includeSnapshots: false });
      const prevCfg = state.config.googleSheet;
      const nextGoogleSheet: GoogleSheetConfig = {
        ...(prevCfg?.appsScriptUrl ? { appsScriptUrl: prevCfg.appsScriptUrl } : {}),
        ...(prevCfg?.bridgeToken ? { bridgeToken: prevCfg.bridgeToken } : {}),
        ...(typeof prevCfg?.autoPushKelola === 'boolean'
          ? { autoPushKelola: prevCfg.autoPushKelola }
          : {}),
        url: cleanedUrl,
        namaSheet,
        mode: 'ONE_WAY_URL',
        autoSyncEnabled:
          typeof body.autoSyncEnabled === 'boolean'
            ? body.autoSyncEnabled
            : Boolean(prevCfg?.autoSyncEnabled),
        autoSyncIntervalMinutes:
          typeof body.autoSyncIntervalMinutes === 'number' &&
          Number.isFinite(body.autoSyncIntervalMinutes)
            ? Math.min(1440, Math.max(1, Math.round(body.autoSyncIntervalMinutes)))
            : prevCfg?.autoSyncIntervalMinutes ?? 15,
        ...(prevCfg?.lastAutoSyncAtISO
          ? { lastAutoSyncAtISO: prevCfg.lastAutoSyncAtISO }
          : {}),
        ...(prevCfg?.url === cleanedUrl && prevCfg?.lastSyncedContentHash
          ? { lastSyncedContentHash: prevCfg.lastSyncedContentHash }
          : {}),
        terakhirTarik,
      };
      await saveConfigOnly({
        ...state.config,
        googleSheet: nextGoogleSheet,
      });
    }

    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Cache-Control': 'no-store',
        'X-Sheet-File-Name': encodeURIComponent(displayFileName),
        'X-Sheet-Preferred-Name': encodeURIComponent(namaSheet),
        'X-Sheet-Synced-At': encodeURIComponent(terakhirTarik),
        'X-Sheet-Cleaned-Url': encodeURIComponent(cleanedUrl),
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan saat menarik data dari Google Sheets.',
      },
      { status: 500 }
    );
  }
}
