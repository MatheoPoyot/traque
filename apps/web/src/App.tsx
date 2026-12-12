import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { ConnectionBanner } from './components/ConnectionBanner';
import { Toast } from './components/toast';
import { CreateScreen } from './screens/CreateScreen';
import { GameScreen } from './screens/GameScreen';
import { HomeScreen } from './screens/HomeScreen';
import { JoinScreen } from './screens/JoinScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { useGameStore } from './store/gameStore';

/** Sans profil, on passe d'abord par l'écran « Ton profil », puis on revient ici. */
function NeedsProfile({ children }: { children: ReactNode }) {
  const profile = useGameStore((s) => s.profile);
  const location = useLocation();
  if (!profile) return <Navigate to={`/profil?next=${encodeURIComponent(location.pathname)}`} replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter>
      <ConnectionBanner />
      <Routes>
        <Route path="/profil" element={<ProfileScreen />} />
        <Route path="/" element={<NeedsProfile><HomeScreen /></NeedsProfile>} />
        <Route path="/creer" element={<NeedsProfile><CreateScreen /></NeedsProfile>} />
        <Route path="/rejoindre" element={<NeedsProfile><JoinScreen /></NeedsProfile>} />
        <Route path="/j/:code" element={<NeedsProfile><JoinScreen /></NeedsProfile>} />
        <Route path="/partie/:code" element={<NeedsProfile><GameScreen /></NeedsProfile>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toast />
    </BrowserRouter>
  );
}
