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
} from '@/lib/google-sheets-bridge';
import {
  parseAppsScriptWebAppUrl,
  parseGoogleSheetsUrl,
} from '@/lib/google-sheets-url';
import { createRequestId, logInfo, safeApiError } from '@/lib/logger';
import {
  buildShellMeta,
  getConfigOnly,
  loadServerState,
  logBerkasAudit,
  saveConfigOnly,
  updateSyncRuntimeMeta,
} from '@/lib/server-store';
import {
  parseJsonWithLimit,
  sheetsActionPostSchema,
  sheetsConfigPutSchema,
} from '@/lib/validation';
import type { GoogleSheetConfig } from '@/types/simon';

export const maxDuration = 60;

export async function GET(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const config = await getConfigOnly();
    return NextResponse.json(
      {
        ok: true,
        googleSheet: config.googleSheet ?? null,
        laporanSyncTerakhir: config.laporanSyncTerakhir ?? null,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/unggah/sheets',
      method: 'GET',
      requestId,
      fallbackMessage: 'Gagal memuat konfigurasi Google Sheets.',
    });
  }
}

export async function PUT(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { data: body } = await parseJsonWithLimit(request, sheetsConfigPutSchema, {
      maxBytes: 32 * 1024,
      invalidMessage: 'Payload konfigurasi Google Sheets tidak valid.',
    });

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
    const actor = auth.session.user?.username || 'admin';

    if (body.clear === true) {
      const nextConfig = { ...state.config };
      delete nextConfig.googleSheet;
      await saveConfigOnly(nextConfig);
      await logBerkasAudit({
        berkasId: 'CONFIG_SHEETS',
        diubahOleh: actor,
        peran: 'ADMIN',
        keterangan: 'Hapus konfigurasi koneksi Google Sheets',
      });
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
          {
            ok: true,
            googleSheet: null,
            shellMeta: buildShellMeta({ ...state, config: nextConfig }),
          },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const parsedScript = parseAppsScriptWebAppUrl(rawScriptUrl);
      if (!parsedScript.ok) {
        return NextResponse.json(
          { ok: false, message: parsedScript.message },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }

      if (rawToken.length < 8) {
        return NextResponse.json(
          {
            ok: false,
            message:
              'Token rahasia bridge wajib diisi minimal 8 karakter agar koneksi 2 arah aman.',
          },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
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
      logInfo('admin.sheets_config.saved', { requestId, actor, mode });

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
      return NextResponse.json(
        { ok: false, message: parsed.message },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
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
    logInfo('admin.sheets_config.saved', { requestId, actor, mode });

    return NextResponse.json(
      {
        ok: true,
        googleSheet: nextGoogleSheet,
        shellMeta: buildShellMeta({ ...state, config: nextConfig }),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return safeApiError(err, {
      route: '/api/admin/unggah/sheets',
      method: 'PUT',
      requestId,
      fallbackMessage: 'Gagal menyimpan konfigurasi Google Sheets.',
    });
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId();
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { data: body } = await parseJsonWithLimit(request, sheetsActionPostSchema, {
      maxBytes: 32 * 1024,
      invalidMessage: 'Payload permintaan Google Sheets tidak valid.',
    });

    if (
      body.action === 'ping' ||
      body.action === 'pull' ||
      body.mode === 'TWO_WAY_APPS_SCRIPT'
    ) {
      const action = body.action || 'pull';
      const config = await getConfigOnly();
      const prevCfg = config.googleSheet;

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
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      if (rawToken.length < 8) {
        return NextResponse.json(
          {
            ok: false,
            message: 'Token rahasia bridge minimal 8 karakter wajib diisi.',
          },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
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
            { status: resPing.status || 502, headers: { 'Cache-Control': 'no-store' } }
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
            { status: resPull.status || 502, headers: { 'Cache-Control': 'no-store' } }
          );
        }

        const syncedAt = formatWaktuWib(new Date());
        const statusMsg = `Tarik pratinjau dari "${resPull.sheetName}" (${syncedAt})`;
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
            statusSinkronTerakhir: statusMsg,
          };
          await Promise.all([
            saveConfigOnly({ ...config, googleSheet: savedCfg }),
            updateSyncRuntimeMeta({ lastPullText: syncedAt, lastStatusMessage: statusMsg }),
          ]);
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

      return NextResponse.json(
        {
          ok: false,
          message: 'Aksi kirim massal ke Google Sheets sudah dinonaktifkan.',
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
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
          { status: fetchErr.status, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      throw fetchErr;
    }

    const { buffer: buf, displayFileName, cleanedUrl, terakhirTarik } = fetched;

    if (body.simpanLink !== false) {
      const config = await getConfigOnly();
      const prevCfg = config.googleSheet;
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
      await Promise.all([
        saveConfigOnly({ ...config, googleSheet: nextGoogleSheet }),
        updateSyncRuntimeMeta({ lastPullText: terakhirTarik }),
      ]);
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
    return safeApiError(err, {
      route: '/api/admin/unggah/sheets',
      method: 'POST',
      requestId,
      fallbackMessage: 'Terjadi kesalahan saat menarik data dari Google Sheets.',
    });
  }
}
