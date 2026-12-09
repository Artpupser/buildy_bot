import '@mantine/core/styles.css';
import './shared/styles.css';
import { createTheme, MantineProvider } from '@mantine/core';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';

const theme = createTheme({
  primaryColor: 'indigo',
  defaultRadius: 'md',
  fontFamily: 'Inter, system-ui, sans-serif',
});
const root = document.getElementById('root');
if (!root) throw new Error('Не найдена точка входа редактора.');
createRoot(root).render(<MantineProvider forceColorScheme="dark" cssVariablesSelector=":root" theme={theme}>
  <App />
</MantineProvider>);
