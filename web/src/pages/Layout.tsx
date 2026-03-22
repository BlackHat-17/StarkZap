import React from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';

const BLUE = '#1a73e8';

const tabs = [
  { to: '/home', icon: '🏠', label: 'Home' },
  { to: '/scanner', icon: '📷', label: 'Scan' },
  { to: '/wallet', icon: '💳', label: 'Wallet' },
];

export default function Layout() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <div style={{ flex: 1, overflowY: 'auto' }}>
        <Outlet />
      </div>
      <nav style={{
        display: 'flex', backgroundColor: '#fff',
        boxShadow: '0 -2px 12px rgba(0,0,0,0.08)',
        position: 'sticky', bottom: 0,
      }}>
        {tabs.map(t => (
          <NavLink key={t.to} to={t.to} style={({ isActive }) => ({
            flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center',
            padding: '10px 0', textDecoration: 'none',
            color: isActive ? BLUE : '#999',
            fontWeight: isActive ? 700 : 400,
          })}>
            <span style={{ fontSize: 22 }}>{t.icon}</span>
            <span style={{ fontSize: 11, marginTop: 2 }}>{t.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
