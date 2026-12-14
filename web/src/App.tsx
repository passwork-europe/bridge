// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect } from 'react';
import { BrowserRouter, HashRouter, Route, Routes, useLocation } from 'react-router';

import { platform } from '@platform';

import { HowProvider, HowRedirect } from '@/components/HowBridgeWorks';
import { NearbyProvider } from '@/components/Nearby';
import { QuickSendHost } from '@/components/QuickSendHost';
import { ToastProvider } from '@/components/Toast';
import { BridgePage } from '@/pages/BridgePage';
import { ChatsPage } from '@/pages/ChatsPage';
import { SharedPage } from '@/pages/SharedPage';
import { ConnectPage } from '@/pages/ConnectPage';
import { DevelopersPage } from '@/pages/DevelopersPage';
import { AgentsPage } from '@/pages/AgentsPage';
import { CasesPage } from '@/pages/CasesPage';
import { HomePage } from '@/pages/HomePage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { isOfficialInstance } from '@/lib/instance';
import { clearPublicMeta } from '@/lib/pageMeta';
import { PrivacyPage } from '@/pages/PrivacyPage';
import { ResponsibleUsePage } from '@/pages/ResponsibleUsePage';

const PUBLIC_PATHS = new Set(['/', '/cases', '/developers', '/agents', '/privacy', '/responsible-use']);

/** A bridge, the embed, and the tool's other screens are not public pages. Their address is not written into the share tags. */
function DropPublicMeta(): null {
  const { pathname } = useLocation();
  useEffect(() => {
    if (PUBLIC_PATHS.has(pathname)) return;
    clearPublicMeta();
  }, [pathname]);
  return null;
}

export function AppRoutes(): React.JSX.Element {
  const official = isOfficialInstance();
  return (
    <ToastProvider>
      <DropPublicMeta />
      <QuickSendHost />
      <NearbyProvider>
        <HowProvider>
          <Routes>
            <Route path="/" element={<HomePage />} />
            {/* the address other sites put in a frame (lib/embed.ts); the tool itself is the home page */}
            <Route path="/embed" element={<HomePage />} />
            <Route path="/b/:id" element={<BridgePage />} />
            <Route path="/connect" element={<ConnectPage />} />
            <Route path="/chats" element={<ChatsPage />} />
            <Route path="/shared" element={<SharedPage />} />
            {/* “How it works” is a window over the app; its old address opens it. */}
            <Route path="/about" element={<HowRedirect />} />
            <Route path="/developers" element={<DevelopersPage />} />
            <Route path="/agents" element={<AgentsPage />} />
            <Route path="/cases" element={<CasesPage />} />
            {official ? <Route path="/responsible-use" element={<ResponsibleUsePage />} /> : null}
            {official ? <Route path="/privacy" element={<PrivacyPage />} /> : null}
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </HowProvider>
      </NearbyProvider>
    </ToastProvider>
  );
}

/**
 * The server build uses clean URLs (the Node server falls back to index.html).
 * Hash routing is used when the platform has no server routes.
 */
export function App(): React.JSX.Element {
  if (platform.router === 'hash') {
    return (
      <HashRouter>
        <AppRoutes />
      </HashRouter>
    );
  }
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
