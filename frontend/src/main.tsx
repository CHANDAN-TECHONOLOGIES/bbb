import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

// Apply saved theme before first paint
if (localStorage.getItem("theme") === "dark") document.documentElement.classList.add("dark");
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
