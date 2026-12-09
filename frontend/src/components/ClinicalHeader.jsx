import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  Bell,
  ShieldCheck,
  Menu,
  Check,
  RefreshCw,
  User,
  Settings,
  LogOut,
  X,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import notificationService from '../services/notificationService';
import {
  deriveHealthStatusBadge,
  deriveUserDisplayName,
  filterQuickLinks,
  getRoleQuickLinks,
  getUserInitials,
} from './clinicalHeaderModel';

const ClinicalHeader = ({
  title,
  subtitle,
  showSearch = true,
  onMenuClick,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search clinical destinations or filter records...',
}) => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  // Real backend /health status
  const [healthState, setHealthState] = useState({ status: 'checking', connected: null });
  const [checkingHealth, setCheckingHealth] = useState(false);

  // Real notifications state
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState('');
  const [markReadError, setMarkReadError] = useState('');
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const notifRef = useRef(null);

  // Controlled/uncontrolled search state + quick-navigation popover
  const [internalQuery, setInternalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchRef = useRef(null);
  const activeSearchValue = searchValue !== undefined ? searchValue : internalQuery;

  // User account dropdown
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const accountRef = useRef(null);

  const checkHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const res = await api.get('/health');
      const data = res?.data;
      if (data?.status === 'healthy' && data?.connected === true) {
        setHealthState({ status: 'healthy', connected: true });
      } else if (data && (data.connected === false || data.status === 'unhealthy')) {
        setHealthState({ status: 'degraded', connected: false });
      } else {
        setHealthState({ status: 'unavailable', connected: null });
      }
    } catch {
      setHealthState({ status: 'unavailable', connected: null });
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setNotifError('');
      return;
    }
    setNotifLoading(true);
    try {
      const data = await notificationService.getMyNotifications();
      setNotifications(Array.isArray(data?.notifications) ? data.notifications : []);
      setUnreadCount(typeof data?.unread_count === 'number' ? data.unread_count : 0);
      setNotifError('');
    } catch {
      setNotifError('Notifications unavailable');
    } finally {
      setNotifLoading(false);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!active) return;
      await checkHealth();
    })();
    return () => {
      active = false;
    };
  }, [checkHealth]);

  useEffect(() => {
    if (!user) return undefined;
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 30000);
    return () => clearInterval(interval);
  }, [user, fetchNotifications]);

  useEffect(() => {
    if (!showNotifMenu && !showAccountMenu && !searchFocused) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setShowNotifMenu(false);
        setShowAccountMenu(false);
        setSearchFocused(false);
      }
    };
    const handleClickOutside = (event) => {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setShowNotifMenu(false);
      }
      if (accountRef.current && !accountRef.current.contains(event.target)) {
        setShowAccountMenu(false);
      }
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setSearchFocused(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showNotifMenu, showAccountMenu, searchFocused]);

  const handleMarkAsRead = async (id, e) => {
    e.stopPropagation();
    setMarkReadError('');
    try {
      await notificationService.markAsRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch {
      setMarkReadError('Unable to mark notification as read.');
    }
  };

  const handleSearchInputChange = (nextValue) => {
    if (onSearchChange) {
      onSearchChange(nextValue);
    } else {
      setInternalQuery(nextValue);
    }
    setSearchFocused(true);
  };

  const quickLinks = useMemo(() => getRoleQuickLinks(user?.role), [user?.role]);
  const filteredLinks = useMemo(
    () => filterQuickLinks(quickLinks, activeSearchValue),
    [quickLinks, activeSearchValue]
  );

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    if (!onSearchChange && filteredLinks.length > 0) {
      setSearchFocused(false);
      navigate(filteredLinks[0].path);
    }
  };

  const statusBadge = deriveHealthStatusBadge(healthState);
  const displayName = deriveUserDisplayName(user);
  const initials = getUserInitials(user);

  return (
    <header className="col-span-12 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white px-4 sm:px-6 py-4 rounded-xl border border-slate-200 shadow-sm sticky top-0 z-30 mb-2">
      <div className="flex items-center gap-3 sm:gap-4 min-w-0">
        {onMenuClick && (
          <button
            type="button"
            onClick={onMenuClick}
            aria-label="Toggle navigation menu"
            className="md:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
          >
            <Menu size={20} />
          </button>
        )}
        <div className="w-10 h-10 bg-[#0F9D8A] rounded-lg flex items-center justify-center text-white shadow-lg shadow-teal-600/20 shrink-0">
          <ShieldCheck size={24} />
        </div>
        <div className="overflow-hidden min-w-0">
          <h1 className="text-[18px] sm:text-[20px] lg:text-[24px] font-bold text-slate-900 leading-none mb-1 truncate">
            {title}
          </h1>
          <p className="text-[10px] lg:text-[12px] font-semibold text-slate-500 uppercase tracking-wider truncate">
            {subtitle}
          </p>
        </div>
      </div>

      {showSearch && (
        <div className="flex-1 max-w-xl lg:px-6 w-full" ref={searchRef}>
          <form onSubmit={handleSearchSubmit} className="relative" role="search" aria-label="Portal search">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} />
            <input
              type="search"
              value={activeSearchValue}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => handleSearchInputChange(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg py-2 pl-10 pr-9 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F9D8A]/20 focus:border-[#0F9D8A] transition-all"
            />
            {activeSearchValue && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => handleSearchInputChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                <X size={14} />
              </button>
            )}

            {searchFocused && (
              <div className="absolute left-0 right-0 mt-2 bg-white rounded-xl border border-slate-200 shadow-xl z-50 overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <span>Quick Navigation</span>
                  {onSearchChange && <span>Also filters visible table</span>}
                </div>
                <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                  {filteredLinks.length === 0 ? (
                    <p className="px-4 py-3 text-xs text-slate-500">
                      No matching portal destinations. Global database search is unavailable in this header.
                    </p>
                  ) : (
                    filteredLinks.slice(0, 6).map((item) => (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => {
                          setSearchFocused(false);
                          navigate(item.path);
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-[#0F9D8A] flex items-center justify-between transition-colors"
                      >
                        <span>{item.label}</span>
                        <ArrowRight size={13} className="text-slate-400" />
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      <div className="flex items-center justify-between sm:justify-end gap-3 lg:gap-4 shrink-0">
        {/* Verified /health API status indicator */}
        <button
          type="button"
          onClick={checkHealth}
          disabled={checkingHealth}
          title="Refresh backend health check"
          aria-label={`Backend status: ${statusBadge.label}. Click to refresh.`}
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-[10px] font-bold uppercase tracking-wider transition-colors disabled:opacity-60 ${statusBadge.pillClass}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dotClass}`} />
          <span>{statusBadge.label}</span>
          <RefreshCw size={11} className={checkingHealth ? 'animate-spin' : ''} />
        </button>

        {/* Real notifications popover */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setShowNotifMenu((open) => !open)}
            aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
            aria-expanded={showNotifMenu}
            aria-haspopup="true"
            className="p-2 text-slate-500 hover:text-[#0F9D8A] hover:bg-slate-100 rounded-lg transition-colors relative"
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 bg-rose-500 text-white text-[9px] font-black flex items-center justify-center rounded-full border-2 border-white">
                {unreadCount}
              </span>
            )}
          </button>

          {showNotifMenu && (
            <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden z-50">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-900">Notifications</span>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#E8F5F3] text-[#0D9488] rounded-full">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={fetchNotifications}
                  disabled={notifLoading}
                  className="text-[10px] font-bold text-[#0F9D8A] hover:underline disabled:opacity-50"
                >
                  {notifLoading ? 'Refreshing…' : 'Refresh'}
                </button>
              </div>

              {markReadError && (
                <p role="alert" className="px-4 py-2 bg-rose-50 text-rose-700 text-[11px] font-semibold border-b border-rose-100">
                  {markReadError}
                </p>
              )}

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                {!user ? (
                  <div className="p-5 text-center text-xs text-slate-500">
                    Sign in to view server notifications.
                  </div>
                ) : notifError ? (
                  <div role="alert" className="p-5 text-center space-y-2">
                    <p className="text-xs font-medium text-rose-700">{notifError}</p>
                    <button
                      type="button"
                      onClick={fetchNotifications}
                      className="text-xs font-bold text-[#0F9D8A] underline"
                    >
                      Retry
                    </button>
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-500">
                    No notifications at this time.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-3.5 flex items-start justify-between gap-3 ${!n.is_read ? 'bg-[#F0FDFA]/60' : ''}`}
                    >
                      <div className="space-y-1 min-w-0">
                        <p className={`text-xs ${!n.is_read ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>
                          {n.title}
                        </p>
                        <p className="text-[11px] text-slate-500 leading-relaxed">{n.message}</p>
                        <p className="text-[10px] text-slate-400 font-medium">{n.created_at}</p>
                      </div>
                      {!n.is_read && (
                        <button
                          type="button"
                          onClick={(e) => handleMarkAsRead(n.id, e)}
                          aria-label={`Mark notification "${n.title}" as read`}
                          title="Mark as read"
                          className="p-1 text-slate-400 hover:text-[#0F9D8A] rounded shrink-0"
                        >
                          <Check size={14} />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Authenticated User Menu with Profile & Settings navigation */}
        <div className="relative" ref={accountRef}>
          {user ? (
            <>
              <button
                type="button"
                onClick={() => setShowAccountMenu((open) => !open)}
                aria-label="Account menu"
                aria-expanded={showAccountMenu}
                aria-haspopup="true"
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors"
              >
                <div className="w-7 h-7 rounded-full bg-[#E8F5F3] text-[#0D9488] border border-[#BDE5DF] flex items-center justify-center font-bold text-xs shrink-0">
                  {initials}
                </div>
                <div className="hidden sm:block text-left">
                  <p className="text-xs font-bold text-slate-800 leading-tight max-w-[140px] truncate">
                    {displayName}
                  </p>
                  <p className="text-[10px] text-slate-500 leading-tight capitalize">
                    {(user?.role || 'Account').replaceAll('_', ' ')}
                  </p>
                </div>
              </button>

              {showAccountMenu && (
                <div className="absolute right-0 mt-2 w-52 bg-white rounded-2xl border border-slate-200 shadow-xl py-1.5 z-50">
                  <div className="px-4 py-2 border-b border-slate-100">
                    <p className="text-xs font-bold text-slate-900 truncate">{displayName}</p>
                    <p className="text-[11px] text-slate-500 truncate">{user?.email || 'Authenticated session'}</p>
                  </div>
                  <Link
                    to="/profile"
                    onClick={() => setShowAccountMenu(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0F9D8A]"
                  >
                    <User size={14} />
                    <span>Profile</span>
                  </Link>
                  <Link
                    to="/settings"
                    onClick={() => setShowAccountMenu(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0F9D8A]"
                  >
                    <Settings size={14} />
                    <span>Settings</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountMenu(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 text-left border-t border-slate-100 mt-1"
                  >
                    <LogOut size={14} />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <Link
              to="/patient/login"
              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
};

export default ClinicalHeader;
