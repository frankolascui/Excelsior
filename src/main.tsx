import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './error-boundary';
import { IconDefs } from './icons';
import { applyTheme, loadTheme } from './theme';
import { initMode } from './mode';
import { installCheckPulse, installShine } from './shine';
import { installDoneFeedback } from './motion';
import { stashHealthHandoff } from './health-handoff';
import { installSpanishForms } from './forms-es';
import { installOffline } from './offline';
import './styles.css';
import './motion.css';
import './mode.css';
import './bars.css';
import './scenes-light.css';

stashHealthHandoff(); // antes de que App lea la pestaña del enlace
applyTheme(loadTheme());
initMode();
installShine();
installCheckPulse();
installDoneFeedback();
installSpanishForms();
createRoot(document.getElementById('root')!).render(<><IconDefs /><ErrorBoundary label="la app"><App /></ErrorBoundary></>);

// Si la app arrancó bien, se permite otra recarga automática la próxima vez que falte un trozo.
setTimeout(() => { try { sessionStorage.removeItem('excelsior:chunk-reload'); } catch { /* nada */ } }, 10_000);

installOffline();
