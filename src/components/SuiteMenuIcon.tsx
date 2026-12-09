import React from 'react';
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Calculator,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  Database,
  FileArchive,
  FileCheck2,
  FileJson,
  FileSpreadsheet,
  FolderKanban,
  Gavel,
  Globe,
  History,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  Library,
  LifeBuoy,
  ListChecks,
  Printer,
  ReceiptText,
  RefreshCw,
  Scale,
  Server,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Terminal,
  Upload,
  Users,
  Wallet,
} from 'lucide-react';
import { SuiteMenuIconKey } from '../config/suiteMenus';

export function renderSuiteMenuIcon(
  iconKey: SuiteMenuIconKey,
  className = 'w-4 h-4'
): React.ReactNode {
  switch (iconKey) {
    case 'dashboard':
      return <LayoutDashboard className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'book':
      return <BookOpen className={className} />;
    case 'receipt':
      return <ReceiptText className={className} />;
    case 'building':
      return <Building2 className={className} />;
    case 'users':
      return <Users className={className} />;
    case 'wallet':
      return <Wallet className={className} />;
    case 'gavel':
      return <Gavel className={className} />;
    case 'json':
      return <FileJson className={className} />;
    case 'calendar':
      return <CalendarClock className={className} />;
    case 'calculator':
      return <Calculator className={className} />;
    case 'file-check':
      return <FileCheck2 className={className} />;
    case 'scale':
      return <Scale className={className} />;
    case 'compare':
      return <ArrowLeftRight className={className} />;
    case 'spreadsheet':
      return <FileSpreadsheet className={className} />;
    case 'folder':
      return <FolderKanban className={className} />;
    case 'award':
      return <Award className={className} />;
    case 'terminal':
      return <Terminal className={className} />;
    case 'printer':
      return <Printer className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'checklist':
      return <ListChecks className={className} />;
    case 'bell':
      return <Bell className={className} />;
    case 'archive':
      return <FileArchive className={className} />;
    case 'database':
      return <Database className={className} />;
    case 'key':
      return <KeyRound className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'settings':
      return <Settings className={className} />;
    case 'sliders':
      return <Sliders className={className} />;
    case 'clipboard':
      return <ClipboardCheck className={className} />;
    case 'lifebuoy':
      return <LifeBuoy className={className} />;
    case 'library':
      return <Library className={className} />;
    case 'landmark':
      return <Landmark className={className} />;
    case 'credit-card':
      return <CreditCard className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'upload':
      return <Upload className={className} />;
    case 'bar-chart':
      return <BarChart3 className={className} />;
    case 'refresh':
      return <RefreshCw className={className} />;
    case 'history':
      return <History className={className} />;
    case 'server':
      return <Server className={className} />;
  }
}
