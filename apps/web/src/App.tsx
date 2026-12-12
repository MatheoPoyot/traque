import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { ConnectionBanner } from './components/ConnectionBanner';
import { Toast } from './components/toast';
import { CreateScreen } from './screens/CreateScreen';
import { GameScreen } from './screens/GameScreen';
import { HomeScreen } from './screens/HomeScreen';
import { DemoScreen } from './screens/DemoScreen';
import { JoinScreen } from './screens/JoinScreen';
import { LeaderboardScreen } from './screens/LeaderboardScreen';
import { ReplayScreen } from './screens/ReplayScreen';
import { TutorialScreen } from './screens/TutorialScreen';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { isOnboarded } from './lib/onboarding';
import { ProfileScreen } from './screens/ProfileScreen';
import { useGameStore } from './store/gameStore';

/**
 * Au tout premier lancement, on passe par l'écran « Bienvenue » (position, installation…).
 * Sans profil, on passe ensuite par l'écran « Ton profil ». Puis on revient ici.
 */
function NeedsProfile({ children }: { children: ReactNode }) {
  const profile = useGameStore((s) => s.profile);
  const location = useLocation();
  if (!isOnboarded()) return <Navigate to={`/bienvenue?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (!profile) return <Navigate to={`/profil?next=${encodeURIComponent(location.pathname)}`} replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter>
      <ConnectionBanner />
      <Routes>
        <Route path="/bienvenue" element={<OnboardingScreen />} />
        <Route path="/profil" element={<ProfileScreen />} />
        <Route path="/" element={<NeedsProfile><HomeScreen /></NeedsProfile>} />
        <Route path="/creer" element={<NeedsProfile><CreateScreen /></NeedsProfile>} />
        <Route path="/rejoindre" element={<NeedsProfile><JoinScreen /></NeedsProfile>} />
        <Route path="/j/:code" element={<NeedsProfile><JoinScreen /></NeedsProfile>} />
        <Route path="/partie/:code" element={<NeedsProfile><GameScreen /></NeedsProfile>} />
        <Route path="/demo" element={<NeedsProfile><DemoScreen /></NeedsProfile>} />
        <Route path="/tutoriel" element={<TutorialScreen />} />
        <Route path="/classement" element={<NeedsProfile><LeaderboardScreen /></NeedsProfile>} />
        <Route path="/replay/:id" element={<NeedsProfile><ReplayScreen /></NeedsProfile>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toast />
    </BrowserRouter>
  );
}
