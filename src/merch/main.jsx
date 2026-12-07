import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { initSmoothScroll } from '../shared/smoothScroll'
import '../styles/base.css'
import '../styles/merch.css'
import MerchPage from './MerchPage.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MerchPage />
  </StrictMode>,
)

initSmoothScroll()
