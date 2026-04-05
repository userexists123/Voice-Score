import { SetupScreen } from './screens/SetupScreen';
import { LiveMatchScreen } from './screens/LiveMatchScreen';
import { ReportScreen } from './screens/ReportScreen';
import { useAppState } from './state/AppStateContext';

function App() {
  const { activeScreen } = useAppState();

  if (activeScreen === 'setup') {
    return <SetupScreen />;
  }

  if (activeScreen === 'live') {
    return <LiveMatchScreen />;
  }

  return <ReportScreen />;
}

export default App;