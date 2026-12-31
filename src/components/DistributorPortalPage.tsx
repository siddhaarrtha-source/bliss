import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileCheck2,
  KeyRound,
  LogIn,
  LogOut,
  ShieldCheck,
  ShoppingBag,
  Upload,
  UserPlus,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  maskAadhaarNumber,
  maskPanNumber,
  normalizeDistributorDiscountPercent,
  type DistributorRecord,
} from '../shared/catalog';

interface DistributorPortalPageProps {
  initialTab?: 'login' | 'signup';
  embedded?: boolean;
  onBackToLogin?: () => void;
  onGoShop: () => void;
  onGoPrivacy: () => void;
}

type PortalMode = 'login' | 'signup' | 'forgot';

const MAX_KYC_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_KYC_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

function KycUploadTile({
  label,
  helperText,
  file,
  previewUrl,
  onSelectFile,
  onClearFile,
}: {
  label: string;
  helperText: string;
  file: File | null;
  previewUrl: string | null;
  onSelectFile: (file: File) => void;
  onClearFile: () => void;
}) {
  return (
    <div className="border border-[#D4DBD1] rounded-lg bg-[#FAFBF9] p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#161D18]">{label}</p>
          <p className="text-[11px] text-[#556157]">{helperText}</p>
        </div>
        {file && (
          <button
            type="button"
            onClick={onClearFile}
            className="text-[11px] font-medium text-[#8C2D23] hover:underline cursor-pointer shrink-0"
          >
            Remove
          </button>
        )}
      </div>

      {previewUrl ? (
        <div className="space-y-2">
          <div className="w-full h-28 rounded-md overflow-hidden border border-[#E1E5DD] bg-white flex items-center justify-center">
            <img
              src={previewUrl}
              alt={`${label} preview`}
              className="w-full h-full object-contain"
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#1A3A2A]">
            <span className="truncate font-medium">{file?.name || 'Document selected'}</span>
            <label className="font-semibold hover:underline cursor-pointer shrink-0">
              Replace
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  e.target.value = '';
                  if (chosen) onSelectFile(chosen);
                }}
              />
            </label>
          </div>
        </div>
      ) : (
        <label className="w-full h-24 rounded-md border border-dashed border-[#C7D2C5] bg-white hover:bg-[#F2F6F3] transition-colors flex flex-col items-center justify-center gap-1.5 cursor-pointer text-center px-3">
          <Upload className="w-4 h-4 text-[#1A3A2A]" aria-hidden="true" />
          <span className="text-xs font-medium text-[#1A3A2A]">Upload Image</span>
          <span className="text-[11px] text-[#6B766C]">PNG, JPG or WebP · Max 5 MB</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              e.target.value = '';
              if (chosen) onSelectFile(chosen);
            }}
          />
        </label>
      )}
    </div>
  );
}

export function DistributorPortalPage({
  initialTab = 'login',
  embedded = false,
  onBackToLogin,
  onGoShop,
  onGoPrivacy,
}: DistributorPortalPageProps) {
  const {
    isDistributor,
    distributorProfile,
    distributorLogin,
    distributorSignUpWithKyc,
    distributorLogout,
    requestPasswordReset,
  } = useStore();

  const [mode, setMode] = useState<PortalMode>(initialTab);
  const [notice, setNotice] = useState<{
    type: 'error' | 'pending' | 'success';
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Signup + KYC form state
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [aadhaarInput, setAadhaarInput] = useState('');
  const [panInput, setPanInput] = useState('');

  const [aadhaarFrontFile, setAadhaarFrontFile] = useState<File | null>(null);
  const [aadhaarBackFile, setAadhaarBackFile] = useState<File | null>(null);
  const [panCardFile, setPanCardFile] = useState<File | null>(null);
  const [aadhaarFrontPreview, setAadhaarFrontPreview] = useState<string | null>(null);
  const [aadhaarBackPreview, setAadhaarBackPreview] = useState<string | null>(null);
  const [panCardPreview, setPanCardPreview] = useState<string | null>(null);

  const [submittedRecord, setSubmittedRecord] = useState<DistributorRecord | null>(null);

  useEffect(() => {
    setMode(initialTab);
    setNotice(null);
  }, [initialTab]);

  useEffect(() => {
    if (!aadhaarFrontFile) {
      setAadhaarFrontPreview(null);
      return;
    }
    const url = URL.createObjectURL(aadhaarFrontFile);
    setAadhaarFrontPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [aadhaarFrontFile]);

  useEffect(() => {
    if (!aadhaarBackFile) {
      setAadhaarBackPreview(null);
      return;
    }
    const url = URL.createObjectURL(aadhaarBackFile);
    setAadhaarBackPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [aadhaarBackFile]);

  useEffect(() => {
    if (!panCardFile) {
      setPanCardPreview(null);
      return;
    }
    const url = URL.createObjectURL(panCardFile);
    setPanCardPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [panCardFile]);

  function handleSelectKycFile(
    file: File,
    setter: (next: File | null) => void,
    label: string
  ) {
    setNotice(null);
    if (!ALLOWED_KYC_TYPES.includes(file.type)) {
      setNotice({
        type: 'error',
        text: `${label} must be a PNG, JPG, or WebP image file.`,
      });
      return;
    }
    if (file.size > MAX_KYC_FILE_BYTES) {
      setNotice({
        type: 'error',
        text: `${label} exceeds the 5 MB file limit. Please choose a smaller file.`,
      });
      return;
    }
    setter(file);
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setBusy(true);
    try {
      await distributorLogin(loginEmail, loginPassword);
      setLoginPassword('');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to sign in to Distributor Portal.';
      const isPending = msg.toLowerCase().includes('pending admin approval');
      setNotice({
        type: isPending ? 'pending' : 'error',
        text: msg,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setBusy(true);
    try {
      await requestPasswordReset(loginEmail);
      setNotice({
        type: 'success',
        text: `If a distributor account is registered for ${loginEmail.trim()}, a password reset link has been sent to that email address.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send password reset link.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSignupSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);

    if (signupPassword !== confirmPassword) {
      setNotice({
        type: 'error',
        text: 'Passwords do not match. Please enter the same password twice.',
      });
      return;
    }

    const cleanAadhaar = aadhaarInput.replace(/\D/g, '');
    if (!/^[0-9]{12}$/.test(cleanAadhaar)) {
      setNotice({
        type: 'error',
        text: 'Please enter a valid 12-digit Aadhaar Card number.',
      });
      return;
    }

    const cleanPan = panInput.trim().toUpperCase();
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
      setNotice({
        type: 'error',
        text: 'Please enter a valid 10-character PAN Card number (e.g., ABCDE1234F).',
      });
      return;
    }

    if (!aadhaarFrontFile || !aadhaarBackFile || !panCardFile) {
      setNotice({
        type: 'error',
        text: 'Please upload Aadhaar Card Front, Aadhaar Card Back, and PAN Card images to complete KYC.',
      });
      return;
    }

    setBusy(true);
    try {
      const created = await distributorSignUpWithKyc({
        fullName,
        businessName,
        email: signupEmail,
        password: signupPassword,
        phone,
        addressLine1,
        city,
        state: stateName,
        postalCode,
        aadhaarNumber: cleanAadhaar,
        panNumber: cleanPan,
        aadhaarFrontFile,
        aadhaarBackFile,
        panCardFile,
      });
      setSubmittedRecord(created);
      setLoginEmail(created.email);
      setSignupPassword('');
      setConfirmPassword('');
      setAadhaarFrontFile(null);
      setAadhaarBackFile(null);
      setPanCardFile(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to submit distributor application right now.',
      });
    } finally {
      setBusy(false);
    }
  }

  // Authenticated & Admin-Approved Distributor View
  if (isDistributor && distributorProfile) {
    const activeDiscountPercent = normalizeDistributorDiscountPercent(
      distributorProfile.discountPercent
    );
    const fullAddress = [
      distributorProfile.addressLine1,
      distributorProfile.city,
      distributorProfile.state,
      distributorProfile.postalCode,
    ]
      .filter(Boolean)
      .join(', ');

    return (
      <section className="max-w-[1200px] mx-auto px-6 py-12 md:py-16 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#E1E5DD]">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold border border-[#C7D2C5] bg-[#F2F6F3] text-[#1A3A2A] rounded-md">
                <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Approved Distributor</span>
              </span>
              {distributorProfile.distributorCode && (
                <span className="font-mono text-xs font-semibold text-[#161D18] px-2.5 py-1 border border-[#E1E5DD] bg-white rounded-md">
                  {distributorProfile.distributorCode}
                </span>
              )}
              {activeDiscountPercent > 0 && (
                <span className="font-mono text-xs font-semibold text-[#1A3A2A] px-2.5 py-1 border border-[#C7D2C5] bg-[#F2F6F3] rounded-md">
                  {activeDiscountPercent}% Overall Cart Discount Active
                </span>
              )}
            </div>
            <h1 className="font-serif text-3xl md:text-4xl font-semibold text-[#161D18]">
              Welcome, {distributorProfile.fullName}
            </h1>
            <p className="text-xs font-mono text-[#556157]">{distributorProfile.email}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onGoShop}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Browse Wellness Catalog</span>
            </button>
            <button
              type="button"
              onClick={distributorLogout}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#8C2D23] border border-[#E7C3BE] bg-[#FDF3F2] rounded-lg hover:bg-[#FBE7E4] transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Distributor Sign Out</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Partner Details Card */}
          <div className="lg:col-span-7 bg-white border border-[#E1E5DD] rounded-xl p-6 md:p-8 space-y-5">
            <div className="flex items-center gap-2.5 pb-4 border-b border-[#E1E5DD]">
              <Building2 className="w-5 h-5 text-[#1A3A2A]" aria-hidden="true" />
              <h2 className="font-serif text-xl font-semibold text-[#161D18]">
                Distributor Partner Profile
              </h2>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-lg bg-[#FAFBF9] border border-[#E1E5DD]">
                <dt className="text-[#556157]">Partner Code</dt>
                <dd className="mt-1 font-mono font-semibold text-[#1A3A2A]">
                  {distributorProfile.distributorCode || 'Assigned'}
                </dd>
              </div>
              <div className="p-3.5 rounded-lg bg-[#FAFBF9] border border-[#E1E5DD]">
                <dt className="text-[#556157]">Business / Agency Name</dt>
                <dd className="mt-1 font-medium text-[#161D18]">
                  {distributorProfile.businessName || 'Individual Partner'}
                </dd>
              </div>
              <div className="p-3.5 rounded-lg bg-[#FAFBF9] border border-[#E1E5DD]">
                <dt className="text-[#556157]">Registered Mobile</dt>
                <dd className="mt-1 font-mono font-medium text-[#161D18]">
                  {distributorProfile.phone}
                </dd>
              </div>
              <div className="p-3.5 rounded-lg bg-[#FAFBF9] border border-[#E1E5DD]">
                <dt className="text-[#556157]">Approved On</dt>
                <dd className="mt-1 font-medium text-[#161D18]">
                  {distributorProfile.approvedAtIso
                    ? new Date(distributorProfile.approvedAtIso).toLocaleDateString('en-IN', {
                        year: 'numeric',
                        month: 'short',
                        day: '2-digit',
                      })
                    : 'Verified'}
                </dd>
              </div>
              <div className="sm:col-span-2 p-3.5 rounded-lg bg-[#F2F6F3] border border-[#C7D2C5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <dt className="text-[#4A554D] font-medium">Partner Cart Discount</dt>
                  <dd className="mt-0.5 text-[11px] text-[#556157]">
                    {activeDiscountPercent > 0
                      ? 'Automatically deducted from your overall cart price at checkout.'
                      : 'No partner discount assigned yet. Admin can enable a cart discount anytime.'}
                  </dd>
                </div>
                <dd className="font-mono text-base font-semibold text-[#1A3A2A] shrink-0">
                  {activeDiscountPercent > 0 ? `${activeDiscountPercent}% OFF` : '0% (Standard)'}
                </dd>
              </div>
              <div className="sm:col-span-2 p-3.5 rounded-lg bg-[#FAFBF9] border border-[#E1E5DD]">
                <dt className="text-[#556157]">Registered Address</dt>
                <dd className="mt-1 font-medium text-[#161D18]">{fullAddress || '—'}</dd>
              </div>
            </dl>
          </div>

          {/* KYC Verification Summary Card */}
          <div className="lg:col-span-5 bg-white border border-[#E1E5DD] rounded-xl p-6 md:p-8 space-y-5">
            <div className="flex items-center gap-2.5 pb-4 border-b border-[#E1E5DD]">
              <FileCheck2 className="w-5 h-5 text-[#1A3A2A]" aria-hidden="true" />
              <h2 className="font-serif text-xl font-semibold text-[#161D18]">
                KYC Verification Record
              </h2>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#F2F6F3] border border-[#C7D2C5]">
                <div>
                  <p className="text-[#556157]">Aadhaar Card Number</p>
                  <p className="mt-0.5 font-mono font-semibold text-[#161D18]">
                    {maskAadhaarNumber(distributorProfile.aadhaarNumber)}
                  </p>
                </div>
                <span className="font-medium text-[#1A3A2A] inline-flex items-center gap-1">
                  <ShieldCheck className="w-4 h-4" />
                  Verified
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#F2F6F3] border border-[#C7D2C5]">
                <div>
                  <p className="text-[#556157]">PAN Card Number</p>
                  <p className="mt-0.5 font-mono font-semibold text-[#161D18]">
                    {maskPanNumber(distributorProfile.panNumber)}
                  </p>
                </div>
                <span className="font-medium text-[#1A3A2A] inline-flex items-center gap-1">
                  <ShieldCheck className="w-4 h-4" />
                  Verified
                </span>
              </div>

              <div className="p-3.5 rounded-lg bg-[#FAFBF9] border border-[#E1E5DD] space-y-1.5 text-[#556157]">
                <p className="font-semibold text-[#161D18]">Uploaded KYC Documents</p>
                <p className="flex items-center gap-1.5 text-[#1A3A2A]">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Aadhaar Front, Aadhaar Back &amp; PAN Card approved on file</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Application Submitted — Pending Admin Approval Confirmation View
  if (submittedRecord) {
    return (
      <section className="max-w-[1200px] mx-auto px-6 py-12 md:py-16">
        <div className="max-w-2xl mx-auto bg-white border border-[#E1E5DD] rounded-xl p-7 md:p-10 space-y-6">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#FFF9ED] border border-[#E6D1A7] text-[#8A5300] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium text-[#8A5300]">Distributor KYC Application</p>
              <h1 className="font-serif text-2xl md:text-3xl font-semibold text-[#161D18]">
                Application Submitted · Pending Admin Approval
              </h1>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-[#FFF9ED] border border-[#E6D1A7] text-xs text-[#6F4E11] leading-relaxed">
            Thank you, <strong>{submittedRecord.fullName}</strong>. Your distributor profile and
            KYC documents (Aadhaar Card Front, Aadhaar Card Back, and PAN Card) have been submitted
            for review. Distributor login stays locked until a store administrator reviews and
            approves your application.
          </div>

          <div className="p-4 rounded-lg bg-[#FAFBF9] border border-[#E1E5DD] space-y-2.5 text-xs">
            <div className="flex justify-between gap-4">
              <span className="text-[#556157]">Registered Email</span>
              <span className="font-mono font-medium text-[#161D18] break-all">
                {submittedRecord.email}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#556157]">Aadhaar Number</span>
              <span className="font-mono text-[#161D18]">
                {maskAadhaarNumber(submittedRecord.aadhaarNumber)}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#556157]">PAN Number</span>
              <span className="font-mono text-[#161D18]">
                {maskPanNumber(submittedRecord.panNumber)}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#556157]">Approval Status</span>
              <span className="font-semibold text-[#8A5300]">Pending Admin Review</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                setSubmittedRecord(null);
                if (embedded && onBackToLogin) {
                  onBackToLogin();
                  return;
                }
                setMode('login');
                setNotice({
                  type: 'pending',
                  text: 'Your application is pending admin approval. Once approved in the Admin Dashboard, you can sign in here.',
                });
              }}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] transition-colors cursor-pointer"
            >
              Go to Distributor Login
            </button>
            <button
              type="button"
              onClick={onGoShop}
              className="px-5 py-2.5 text-xs font-medium text-[#161D18] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] transition-colors cursor-pointer"
            >
              Return to Store
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className={embedded ? 'space-y-6' : 'max-w-[1200px] mx-auto px-6 py-12 md:py-16'}>
      {!embedded && (
        <div className="max-w-2xl pb-8 border-b border-[#E1E5DD] mb-10">
          <p className="text-xs font-medium tracking-wide text-[#556157] mb-1.5">
            Bliss Partner Network
          </p>
          <h1 className="font-serif text-3xl md:text-4xl font-semibold text-[#161D18]">
            Distributor Login &amp; Sign Up
          </h1>
          <p className="mt-2 text-sm md:text-base text-[#4A554D] leading-relaxed">
            Apply to become an authorized Bliss wellness distributor by submitting your Aadhaar &amp;
            PAN KYC verification. Once approved by our admin team, sign in to access your partner
            account.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-8 bg-white border border-[#E1E5DD] rounded-xl p-5 sm:p-6 md:p-8 space-y-6">
          {!embedded && (mode === 'login' || mode === 'signup') ? (
            <div className="grid grid-cols-2 gap-1.5 sm:gap-2 p-1 bg-[#F2F4F0] rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setNotice(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 sm:px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer text-center ${
                  mode === 'login'
                    ? 'bg-white text-[#1A3A2A] shadow-sm'
                    : 'text-[#556157] hover:text-[#161D18]'
                }`}
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Distributor Login</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setNotice(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-2 sm:px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer text-center ${
                  mode === 'signup'
                    ? 'bg-white text-[#1A3A2A] shadow-sm'
                    : 'text-[#556157] hover:text-[#161D18]'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Distributor Sign Up (KYC)</span>
              </button>
            </div>
          ) : !embedded ? (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setNotice(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Distributor Login</span>
            </button>
          ) : null}

          <div>
            <h2 className="font-serif text-xl font-semibold text-[#161D18]">
              {mode === 'login' && 'Approved Distributor Login'}
              {mode === 'signup' && 'Distributor Registration & KYC Verification'}
              {mode === 'forgot' && 'Reset Distributor Password'}
            </h2>
            <p className="mt-1 text-xs text-[#556157] leading-relaxed">
              {mode === 'login' &&
                'Sign in with your registered distributor email and password after your KYC application has been approved by Admin.'}
              {mode === 'signup' &&
                'Complete your contact details and upload clear Aadhaar Front, Aadhaar Back, and PAN Card images for Admin verification.'}
              {mode === 'forgot' &&
                'Enter your registered distributor email address to receive a password reset link.'}
            </p>
          </div>

          {notice && (
            <div
              className={`rounded-lg px-4 py-3 text-xs leading-relaxed border ${
                notice.type === 'error'
                  ? 'bg-[#FDF3F2] border-[#E7C3BE] text-[#8C2D23]'
                  : notice.type === 'pending'
                    ? 'bg-[#FFF9ED] border-[#E6D1A7] text-[#6F4E11]'
                    : 'bg-[#F2F6F3] border-[#C7D2C5] text-[#1A3A2A]'
              }`}
            >
              {notice.text}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <label className="block space-y-1.5 text-xs">
                <span className="font-medium text-[#161D18]">Distributor Email Address</span>
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="partner@example.com"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                />
              </label>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <label htmlFor="distributor-login-password" className="font-medium text-[#161D18]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setNotice(null);
                      setLoginPassword('');
                    }}
                    className="text-xs font-medium text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="distributor-login-password"
                    required
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#556157] hover:text-[#161D18] cursor-pointer"
                  >
                    {showLoginPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {busy ? 'Verifying Distributor Approval...' : 'Distributor Login'}
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <label className="block space-y-1.5 text-xs">
                <span className="font-medium text-[#161D18]">Registered Distributor Email</span>
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="partner@example.com"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                />
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span>{busy ? 'Sending Reset Link...' : 'Send Password Reset Link'}</span>
              </button>
            </form>
          )}

          {mode === 'signup' && (
            <form onSubmit={handleSignupSubmit} className="space-y-6">
              {/* Contact & Business Details */}
              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#4A554D]">
                  1. Partner &amp; Contact Information
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <label className="space-y-1.5">
                    <span className="font-medium text-[#161D18]">Full Name *</span>
                    <input
                      required
                      minLength={2}
                      maxLength={100}
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Applicant full legal name"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <span className="font-medium text-[#161D18]">
                      Business / Agency Name (Optional)
                    </span>
                    <input
                      maxLength={120}
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g., Green Valley Wellness Agency"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <label className="space-y-1.5">
                    <span className="font-medium text-[#161D18]">Email Address *</span>
                    <input
                      required
                      type="email"
                      autoComplete="email"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      placeholder="partner@example.com"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <span className="font-medium text-[#161D18]">Mobile Number *</span>
                    <input
                      required
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <label className="space-y-1.5">
                    <span className="font-medium text-[#161D18]">Password *</span>
                    <div className="relative">
                      <input
                        required
                        minLength={6}
                        type={showSignupPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full px-3.5 py-2.5 pr-10 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignupPassword((prev) => !prev)}
                        aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#556157] hover:text-[#161D18] cursor-pointer"
                      >
                        {showSignupPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </label>

                  <label className="space-y-1.5">
                    <span className="font-medium text-[#161D18]">Confirm Password *</span>
                    <input
                      required
                      minLength={6}
                      type={showSignupPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>
                </div>
              </div>

              {/* Address Details */}
              <div className="space-y-4 pt-4 border-t border-[#E1E5DD]">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#4A554D]">
                  2. Business / Residential Address
                </p>

                <label className="block space-y-1.5 text-xs">
                  <span className="font-medium text-[#161D18]">Street / Shop Address *</span>
                  <input
                    required
                    minLength={3}
                    maxLength={160}
                    type="text"
                    value={addressLine1}
                    onChange={(e) => setAddressLine1(e.target.value)}
                    placeholder="Building / Shop No., Street, Area"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <label className="space-y-1.5">
                    <span className="font-medium text-[#161D18]">City *</span>
                    <input
                      required
                      minLength={2}
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Hyderabad"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <span className="font-medium text-[#161D18]">State *</span>
                    <input
                      required
                      minLength={2}
                      type="text"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Telangana"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <span className="font-medium text-[#161D18]">PIN Code *</span>
                    <input
                      required
                      minLength={4}
                      maxLength={12}
                      type="text"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      placeholder="500034"
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>
                </div>
              </div>

              {/* KYC Details */}
              <div className="space-y-4 pt-4 border-t border-[#E1E5DD]">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#4A554D]">
                    3. KYC Identity Verification (Required for Admin Approval)
                  </p>
                  <p className="mt-1 text-[11px] text-[#556157]">
                    KYC numbers and document images are visible strictly to authorized Bliss store
                    administrators for partner verification.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <label className="space-y-1.5">
                    <span className="font-medium text-[#161D18]">
                      Aadhaar Card Number (12 Digits) *
                    </span>
                    <input
                      required
                      type="text"
                      inputMode="numeric"
                      maxLength={14}
                      value={aadhaarInput}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                        const grouped = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
                        setAadhaarInput(grouped);
                      }}
                      placeholder="1234 5678 9012"
                      className="w-full px-3.5 py-2.5 text-sm font-mono tracking-wider border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <span className="font-medium text-[#161D18]">PAN Card Number *</span>
                    <input
                      required
                      type="text"
                      maxLength={10}
                      value={panInput}
                      onChange={(e) =>
                        setPanInput(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)
                        )
                      }
                      placeholder="ABCDE1234F"
                      className="w-full px-3.5 py-2.5 text-sm font-mono uppercase tracking-wider border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <KycUploadTile
                    label="Aadhaar Card Front *"
                    helperText="Clear photo showing name & photo"
                    file={aadhaarFrontFile}
                    previewUrl={aadhaarFrontPreview}
                    onSelectFile={(f) =>
                      handleSelectKycFile(f, setAadhaarFrontFile, 'Aadhaar Card Front')
                    }
                    onClearFile={() => setAadhaarFrontFile(null)}
                  />
                  <KycUploadTile
                    label="Aadhaar Card Back *"
                    helperText="Clear photo showing full address"
                    file={aadhaarBackFile}
                    previewUrl={aadhaarBackPreview}
                    onSelectFile={(f) =>
                      handleSelectKycFile(f, setAadhaarBackFile, 'Aadhaar Card Back')
                    }
                    onClearFile={() => setAadhaarBackFile(null)}
                  />
                  <KycUploadTile
                    label="PAN Card Image *"
                    helperText="Clear photo showing PAN & name"
                    file={panCardFile}
                    previewUrl={panCardPreview}
                    onSelectFile={(f) => handleSelectKycFile(f, setPanCardFile, 'PAN Card')}
                    onClearFile={() => setPanCardFile(null)}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {busy
                  ? 'Uploading KYC & Submitting Application...'
                  : 'Submit Distributor Application for Approval'}
              </button>

              <div className="pt-4 border-t border-[#E1E5DD] text-center text-xs text-[#556157]">
                Already an approved distributor?{' '}
                <button
                  type="button"
                  onClick={() => {
                    if (embedded && onBackToLogin) {
                      onBackToLogin();
                    } else {
                      setMode('login');
                      setNotice(null);
                    }
                  }}
                  className="font-semibold text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
                >
                  Distributor Login
                </button>
              </div>
            </form>
          )}

          {mode === 'login' && (
            <div className="pt-4 border-t border-[#E1E5DD] text-center text-xs text-[#556157]">
              Want to become a distributor partner?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setNotice(null);
                }}
                className="font-semibold text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
              >
                Distributor Sign Up (KYC)
              </button>
            </div>
          )}

          <p className="text-center text-xs text-[#556157] pt-1">
            By applying or signing in, you acknowledge our{' '}
            <button
              type="button"
              onClick={onGoPrivacy}
              className="font-medium text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
            >
              Privacy &amp; Product Policy
            </button>
            .
          </p>
        </div>

        {/* Right Column: Approval Process Overview */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white border border-[#E1E5DD] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-[#1A3A2A]">
              <Briefcase className="w-5 h-5" aria-hidden="true" />
              <h3 className="font-serif text-lg font-semibold text-[#161D18]">
                How Distributor Onboarding Works
              </h3>
            </div>

            <ol className="space-y-3 text-xs text-[#4A554D] leading-relaxed list-decimal pl-4">
              <li>
                <strong className="text-[#161D18]">Submit Sign Up &amp; KYC:</strong> Enter your
                contact details along with Aadhaar Card (front &amp; back) and PAN Card details.
              </li>
              <li>
                <strong className="text-[#161D18]">Admin KYC Verification:</strong> Your
                application enters pending status in our Admin Dashboard for document review.
              </li>
              <li>
                <strong className="text-[#161D18]">Approval &amp; Login Unlock:</strong> Once
                approved by Admin, a Distributor Code is issued and your Distributor Login is
                activated.
              </li>
            </ol>
          </div>

          <div className="bg-[#FAFBF9] border border-[#E1E5DD] rounded-xl p-6 space-y-3">
            <p className="font-serif text-base font-semibold text-[#161D18]">
              Looking for Retail Shopping?
            </p>
            <p className="text-xs text-[#556157] leading-relaxed">
              Customers can browse organic, herbal, and Ayurvedic wellness essentials directly from
              our storefront.
            </p>
            <button
              type="button"
              onClick={onGoShop}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] transition-colors cursor-pointer"
            >
              Explore Shop
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
