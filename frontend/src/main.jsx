import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import './styles.css'
import './delight.css'
import { AuthProvider } from './auth'
import { ThemeProvider } from './ThemeContext'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Fleet from './pages/Fleet'
import Shipments from './pages/Shipments'
import ShipmentDetail from './pages/ShipmentDetail'
import Predict from './pages/Predict'
import RoutesPage from './pages/RoutesPage'
import Forecast from './pages/Forecast'
import Ledger from './pages/Ledger'
import Inventory from './pages/Inventory'
import Track from './pages/Track'
import Reports from './pages/Reports'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/track" element={<Track />} />
          <Route path="/track/:ebl" element={<Track />} />
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="fleet" element={<Fleet />} />
            <Route path="shipments" element={<Shipments />} />
            <Route path="shipments/:id" element={<ShipmentDetail />} />
            <Route path="predict" element={<Predict />} />
            <Route path="routes" element={<RoutesPage />} />
            <Route path="forecast" element={<Forecast />} />
            <Route path="inventory" element={<Inventory />} />
            <Route path="ledger" element={<Ledger />} />
            <Route path="reports" element={<Reports />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    </ThemeProvider>
  </React.StrictMode>
)
