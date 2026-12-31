import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { isEmailPasswordProviderEnabled } from '../lib/firebase';
import { formatCurrency, type OrderRecord } from '../shared/catalog';
import { DistributorPortalPage } from './DistributorPortalPage';

interface MyAccountPageProps {
  initialAuthMode?: 'login' | 'signup';
  initialResetCode?: string | null;
  initialVerifyCode?: string | null;
  onClearResetCode?: () => void;
  onOpenOrders: () => void;
  onOpenTracking: () => void;
  onOpenOrderTracking?: (orderNumber: string) => void;
  onOpenInvoice?: (order: OrderRecord) => void;
  onGoShop: () => void;
  onGoPrivacy: () => void;
  onOpenAdmin: () => void;
  onOpenDistributor?: () => void;
}

type AuthMode =
  | 'login'
  | 'signup'
  | 'forgot'
  | 'reset'
  | 'distributor-signup'
  | 'distributor-forgot';

export function MyAccountPage({
  initialAuthMode = 'login',
  initialResetCode = null,
  initialVerifyCode = null,
  onClearResetCode,
  onOpenOrders,
  onOpenTracking,
  onOpenOrderTracking,
  onOpenInvoice,
  onGoShop,
  onGoPrivacy,
  onOpenAdmin,
  onOpenDistributor,
}: MyAccountPageProps) {
  const {
    user,
    isAdmin,
    isDistributor,
    distributorProfile,
    distributorLogin,
    userProfile,
    orders,
    ordersLoading,
    refreshOrders,
    signInWithGoogle,
    loginWithEmail,
    registerWithEmail,
    requestPasswordReset,
    verifyResetCode,
    confirmResetPassword,
    verifyEmailActionCode,
    resendVerificationEmail,
    saveUserProfile,
    logout,
  } = useStore();

  const [authMode, setAuthMode] = useState<AuthMode>(
    initialResetCode ? 'reset' : initialAuthMode
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );
  const [resetEmailTarget, setResetEmailTarget] = useState('');
  const [resetCodeValid, setResetCodeValid] = useState<boolean | null>(
    initialResetCode ? null : false
  );
  const [emailProviderEnabled, setEmailProviderEnabled] = useState<boolean | null>(null);

  // Distributor Login card state
  const [distEmail, setDistEmail] = useState('');
  const [distPassword, setDistPassword] = useState('');
  const [showDistPassword, setShowDistPassword] = useState(false);
  const [distBusy, setDistBusy] = useState(false);
  const [distNotice, setDistNotice] = useState<{
    type: 'error' | 'pending' | 'success';
    text: string;
  } | null>(null);

  // Profile form state when signed in
  const [pName, setPName] = useState('');
  const [pPhone, setPPhone] = useState('');
  const [pLine1, setPLine1] = useState('');
  const [pCity, setPCity] = useState('');
  const [pState, setPState] = useState('');
  const [pPostal, setPPostal] = useState('');
  const [pCountry, setPCountry] = useState('India');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    void refreshOrders();
    const onFocus = () => {
      void refreshOrders();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshOrders, user]);
  const [verifySent, setVerifySent] = useState(false);

  useEffect(() => {
    if (initialResetCode || user) return;
    setAuthMode(initialAuthMode);
    setAuthNotice(null);
  }, [initialAuthMode, initialResetCode, user]);

  useEffect(() => {
    if (!initialResetCode) return;
    let active = true;
    setAuthMode('reset');
    setResetCodeValid(null);
    setAuthNotice(null);
    verifyResetCode(initialResetCode)
      .then((verifiedEmail) => {
        if (!active) return;
        setResetEmailTarget(verifiedEmail);
        setResetCodeValid(true);
      })
      .catch((err) => {
        if (!active) return;
        setResetCodeValid(false);
        setAuthNotice({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'This password reset link is invalid or has expired.',
        });
      });
    return () => {
      active = false;
    };
  }, [initialResetCode, verifyResetCode]);

  useEffect(() => {
    if (!initialVerifyCode) return;
    let active = true;
    verifyEmailActionCode(initialVerifyCode)
      .then(() => {
        if (!active) return;
        onClearResetCode?.();
        const successMsg = 'Your email address has been verified. You can now log in or continue shopping.';
        setAuthNotice({ type: 'success', text: successMsg });
        setProfileNotice({ type: 'success', text: successMsg });
      })
      .catch((err) => {
        if (!active) return;
        const errMsg =
          err instanceof Error
            ? err.message
            : 'This email verification link is invalid or expired.';
        setAuthNotice({ type: 'error', text: errMsg });
        setProfileNotice({ type: 'error', text: errMsg });
      });
    return () => {
      active = false;
    };
  }, [initialVerifyCode, verifyEmailActionCode, onClearResetCode]);

  useEffect(() => {
    if (user) return;
    let active = true;
    isEmailPasswordProviderEnabled().then((enabled) => {
      if (active) setEmailProviderEnabled(enabled);
    });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    setPName(userProfile?.displayName || user.displayName || '');
    setPPhone(userProfile?.phone || '');
    setPLine1(userProfile?.addressLine1 || '');
    setPCity(userProfile?.city || '');
    setPState(userProfile?.state || '');
    setPPostal(userProfile?.postalCode || '');
    setPCountry(userProfile?.country || 'India');
  }, [user, userProfile]);

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthNotice(null);

    if (authMode === 'signup' && password !== confirmPassword) {
      setAuthNotice({
        type: 'error',
        text: 'Passwords do not match. Please enter the same password twice.',
      });
      return;
    }

    setAuthBusy(true);
    try {
      if (authMode === 'login') {
        await loginWithEmail(email, password);
        setPassword('');
      } else if (authMode === 'signup') {
        await registerWithEmail(fullName, email, password);
        setPassword('');
        setConfirmPassword('');
      }
    } catch (err) {
      setAuthNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Authentication could not be completed.',
      });
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthNotice(null);
    setAuthBusy(true);
    try {
      await requestPasswordReset(email);
      setAuthNotice({
        type: 'success',
        text: `If an Email & Password account is registered for ${email.trim()}, a password reset link has been sent to that email. Please check Inbox, Spam, and Promotions folders (accounts created only with Google Sign-In do not have a separate password).`,
      });
    } catch (err) {
      setAuthNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send password reset email.',
      });
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleConfirmResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!initialResetCode) return;
    setAuthNotice(null);

    if (password.length < 6) {
      setAuthNotice({ type: 'error', text: 'New password must be at least 6 characters long.' });
      return;
    }
    if (password !== confirmPassword) {
      setAuthNotice({
        type: 'error',
        text: 'Passwords do not match. Please confirm your new password.',
      });
      return;
    }

    setAuthBusy(true);
    try {
      await confirmResetPassword(initialResetCode, password);
      const updatedEmail = resetEmailTarget;
      setPassword('');
      setConfirmPassword('');
      onClearResetCode?.();
      setAuthMode('login');
      if (updatedEmail) setEmail(updatedEmail);
      setAuthNotice({
        type: 'success',
        text: 'Your password has been reset successfully. You can now log in with your new password.',
      });
    } catch (err) {
      setAuthNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to reset password.',
      });
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleGoogleAuth() {
    setAuthNotice(null);
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setProfileNotice(null);
    setProfileBusy(true);
    try {
      await saveUserProfile({
        displayName: pName.trim() || user.displayName || 'Bliss Customer',
        email: user.email || '',
        phone: pPhone.trim(),
        addressLine1: pLine1.trim(),
        city: pCity.trim(),
        state: pState.trim(),
        postalCode: pPostal.trim(),
        country: pCountry.trim() || 'India',
      });
      setProfileNotice({ type: 'success', text: 'Your delivery profile has been saved.' });
    } catch (err) {
      setProfileNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to save profile. Please verify your email first.',
      });
    } finally {
      setProfileBusy(false);
    }
  }

  async function handleResendVerification() {
    setProfileNotice(null);
    try {
      await resendVerificationEmail();
      setVerifySent(true);
      setProfileNotice({
        type: 'success',
        text: 'Verification email sent. Please check your inbox and refresh once verified.',
      });
    } catch (err) {
      setProfileNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send verification email.',
      });
    }
  }

  async function handleDistributorLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setDistNotice(null);
    setDistBusy(true);
    try {
      await distributorLogin(distEmail, distPassword);
      setDistPassword('');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to sign in to Distributor Portal.';
      const isPending = msg.toLowerCase().includes('pending admin approval');
      setDistNotice({
        type: isPending ? 'pending' : 'error',
        text: msg,
      });
    } finally {
      setDistBusy(false);
    }
  }

  async function handleDistributorForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setDistNotice(null);
    setDistBusy(true);
    try {
      await requestPasswordReset(distEmail);
      setDistNotice({
        type: 'success',
        text: `If a distributor account is registered for ${distEmail.trim()}, a password reset link has been sent to that email address.`,
      });
    } catch (err) {
      setDistNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send password reset link.',
      });
    } finally {
      setDistBusy(false);
    }
  }

  if (isDistributor && distributorProfile && !user && authMode !== 'reset') {
    return (
      <DistributorPortalPage
        initialTab="login"
        onGoShop={onGoShop}
        onGoPrivacy={onGoPrivacy}
      />
    );
  }

  if (!user || authMode === 'reset') {
    return (
      <section className="max-w-[1200px] mx-auto px-6 py-12 md:py-16">
        <div className="max-w-2xl pb-8 border-b border-[#E1E5DD] mb-10">
          <p className="text-xs font-medium tracking-wide text-[#556157] mb-1.5">My Account</p>
          <h1 className="font-serif text-3xl md:text-4xl font-semibold text-[#161D18]">
            {authMode === 'distributor-signup'
              ? 'Distributor Sign Up (KYC)'
              : authMode === 'signup'
                ? 'Customer Sign Up'
                : authMode === 'reset'
                  ? 'Reset Password'
                  : 'Customer & Distributor Login'}
          </h1>
          <p className="mt-2 text-sm md:text-base text-[#4A554D] leading-relaxed">
            {authMode === 'distributor-signup'
              ? 'Apply to become an authorized Bliss wellness distributor by submitting your Aadhaar & PAN KYC verification.'
              : authMode === 'signup'
                ? 'Create your Bliss customer account to save delivery details, view invoices, and track orders.'
                : 'Sign in to your Bliss customer account or approved distributor partner account. New users can sign up below either login.'}
          </p>
        </div>

        {authMode === 'login' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
            {/* Left Card: Customer Login */}
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5 sm:p-6 md:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-5">
                <div>
                  <h2 className="font-serif text-xl font-semibold text-[#161D18] flex items-center gap-2">
                    <LogIn className="w-5 h-5 text-[#1A3A2A] shrink-0" aria-hidden="true" />
                    <span>Customer Login</span>
                  </h2>
                  <p className="mt-1 text-xs text-[#556157] leading-relaxed">
                    Log in with your registered customer Email &amp; Password, or continue with Google.
                  </p>
                </div>

                {emailProviderEnabled === false && (
                  <div className="rounded-lg px-4 py-3 text-xs leading-relaxed border bg-[#FFF9ED] border-[#E6D1A7] text-[#6F4E11]">
                    <strong>Action required in Firebase Console:</strong> Email/Password login is
                    currently disabled for this store. Enable{' '}
                    <strong>Authentication &gt; Sign-in method &gt; Email/Password</strong> in Firebase
                    Console, or use <strong>Continue with Google</strong> below.
                  </div>
                )}

                {authNotice && (
                  <div
                    className={`rounded-lg px-4 py-3 text-xs leading-relaxed border ${
                      authNotice.type === 'error'
                        ? 'bg-[#FDF3F2] border-[#E7C3BE] text-[#8C2D23]'
                        : 'bg-[#F2F6F3] border-[#C7D2C5] text-[#1A3A2A]'
                    }`}
                  >
                    {authNotice.text}
                  </div>
                )}

                <form onSubmit={handleEmailSubmit} className="space-y-4">
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-medium text-[#161D18]">Email Address</span>
                    <input
                      required
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <label htmlFor="account-password" className="font-medium text-[#161D18]">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('forgot');
                          setAuthNotice(null);
                          setPassword('');
                        }}
                        className="text-xs font-medium text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="account-password"
                        required
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full px-3.5 py-2.5 pr-10 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#556157] hover:text-[#161D18] cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {authBusy ? 'Please wait...' : 'Customer Login'}
                  </button>
                </form>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-[#E1E5DD]" />
                  <span className="px-3 text-xs text-[#6B766C]">or continue with</span>
                  <div className="flex-grow border-t border-[#E1E5DD]" />
                </div>

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleGoogleAuth}
                  className="w-full py-2.5 px-5 text-sm font-medium text-[#161D18] bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] disabled:opacity-50 transition-colors cursor-pointer inline-flex items-center justify-center gap-2.5"
                >
                  <Mail className="w-4 h-4 text-[#1A3A2A]" aria-hidden="true" />
                  <span>Continue with Google</span>
                </button>
              </div>

              <div className="pt-4 border-t border-[#E1E5DD] text-center text-xs text-[#556157]">
                Don&apos;t have a customer account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setAuthNotice(null);
                  }}
                  className="font-semibold text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
                >
                  Customer Sign Up
                </button>
              </div>
            </div>

            {/* Right Card: Distributor Login */}
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-5 sm:p-6 md:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-5">
                <div>
                  <h2 className="font-serif text-xl font-semibold text-[#161D18] flex items-center gap-2">
                    <Briefcase className="w-5 h-5 text-[#1A3A2A] shrink-0" aria-hidden="true" />
                    <span>Distributor Login</span>
                  </h2>
                  <p className="mt-1 text-xs text-[#556157] leading-relaxed">
                    Sign in with your approved distributor partner email and password to unlock
                    partner pricing.
                  </p>
                </div>

                {distNotice && (
                  <div
                    className={`rounded-lg px-4 py-3 text-xs leading-relaxed border ${
                      distNotice.type === 'error'
                        ? 'bg-[#FDF3F2] border-[#E7C3BE] text-[#8C2D23]'
                        : distNotice.type === 'pending'
                          ? 'bg-[#FFF9ED] border-[#E6D1A7] text-[#6F4E11]'
                          : 'bg-[#F2F6F3] border-[#C7D2C5] text-[#1A3A2A]'
                    }`}
                  >
                    {distNotice.text}
                  </div>
                )}

                <form onSubmit={handleDistributorLoginSubmit} className="space-y-4">
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-medium text-[#161D18]">Distributor Email Address</span>
                    <input
                      required
                      type="email"
                      autoComplete="email"
                      value={distEmail}
                      onChange={(e) => setDistEmail(e.target.value)}
                      placeholder="partner@example.com"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <label htmlFor="myacc-dist-password" className="font-medium text-[#161D18]">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('distributor-forgot');
                          setDistNotice(null);
                          setDistPassword('');
                        }}
                        className="text-xs font-medium text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="myacc-dist-password"
                        required
                        type={showDistPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={distPassword}
                        onChange={(e) => setDistPassword(e.target.value)}
                        placeholder="Enter your distributor password"
                        className="w-full px-3.5 py-2.5 pr-10 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowDistPassword((prev) => !prev)}
                        aria-label={showDistPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#556157] hover:text-[#161D18] cursor-pointer"
                      >
                        {showDistPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={distBusy}
                    className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {distBusy ? 'Verifying Approval...' : 'Distributor Login'}
                  </button>
                </form>

                <div className="rounded-lg bg-[#FAFBF9] border border-[#E1E5DD] p-4 text-xs text-[#556157] leading-relaxed">
                  New distributor applications require Aadhaar Card (front &amp; back) and PAN Card
                  KYC verification with admin approval before login is enabled.
                </div>
              </div>

              <div className="pt-4 border-t border-[#E1E5DD] text-center text-xs text-[#556157]">
                Want to become a distributor partner?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('distributor-signup');
                    setDistNotice(null);
                  }}
                  className="font-semibold text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
                >
                  Distributor Sign Up (KYC)
                </button>
              </div>
            </div>
          </div>
        )}

        {authMode === 'distributor-signup' && (
          <div className="space-y-6">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setDistNotice(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Customer &amp; Distributor Login</span>
            </button>

            <DistributorPortalPage
              initialTab="signup"
              embedded
              onBackToLogin={() => {
                setAuthMode('login');
                setDistNotice(null);
              }}
              onGoShop={onGoShop}
              onGoPrivacy={onGoPrivacy}
            />
          </div>
        )}

        {(authMode === 'signup' ||
          authMode === 'forgot' ||
          authMode === 'reset' ||
          authMode === 'distributor-forgot') && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-7 bg-white border border-[#E1E5DD] rounded-xl p-5 sm:p-6 md:p-8 space-y-6">
              <button
                type="button"
                onClick={() => {
                  onClearResetCode?.();
                  setAuthMode('login');
                  setAuthNotice(null);
                  setDistNotice(null);
                  setPassword('');
                  setConfirmPassword('');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to Customer &amp; Distributor Login</span>
              </button>

              <div>
                <h2 className="font-serif text-xl font-semibold text-[#161D18]">
                  {authMode === 'signup' && 'Create Customer Account'}
                  {authMode === 'forgot' && 'Customer Forgot Password'}
                  {authMode === 'distributor-forgot' && 'Distributor Forgot Password'}
                  {authMode === 'reset' && 'Set a New Password'}
                </h2>
                <p className="mt-1 text-xs text-[#556157] leading-relaxed">
                  {authMode === 'signup' &&
                    'Register with your Email Address and Password to store your Bliss customer profile securely.'}
                  {authMode === 'forgot' &&
                    'Enter your registered email address below and we will email you a password reset link.'}
                  {authMode === 'distributor-forgot' &&
                    'Enter your registered distributor email address to receive a password reset link.'}
                  {authMode === 'reset' &&
                    (resetEmailTarget
                      ? `Create a new password for ${resetEmailTarget}.`
                      : 'Verifying your password reset link...')}
                </p>
              </div>

              {authMode === 'signup' && emailProviderEnabled === false && (
                <div className="rounded-lg px-4 py-3 text-xs leading-relaxed border bg-[#FFF9ED] border-[#E6D1A7] text-[#6F4E11]">
                  <strong>Action required in Firebase Console:</strong> Email/Password login is
                  currently disabled for this store. Enable{' '}
                  <strong>Authentication &gt; Sign-in method &gt; Email/Password</strong> in Firebase
                  Console, or use <strong>Continue with Google</strong> below.
                </div>
              )}

              {(authMode === 'distributor-forgot' ? distNotice : authNotice) && (
                <div
                  className={`rounded-lg px-4 py-3 text-xs leading-relaxed border ${
                    (authMode === 'distributor-forgot' ? distNotice : authNotice)?.type === 'error'
                      ? 'bg-[#FDF3F2] border-[#E7C3BE] text-[#8C2D23]'
                      : 'bg-[#F2F6F3] border-[#C7D2C5] text-[#1A3A2A]'
                  }`}
                >
                  {(authMode === 'distributor-forgot' ? distNotice : authNotice)?.text}
                </div>
              )}

              {authMode === 'signup' && (
                <>
                  <form onSubmit={handleEmailSubmit} className="space-y-4">
                    <label className="block space-y-1.5 text-xs">
                      <span className="font-medium text-[#161D18]">Full Name</span>
                      <input
                        required
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Enter your full name"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                      />
                    </label>

                    <label className="block space-y-1.5 text-xs">
                      <span className="font-medium text-[#161D18]">Email Address</span>
                      <input
                        required
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                      />
                    </label>

                    <div className="space-y-1.5 text-xs">
                      <label htmlFor="account-signup-password" className="font-medium text-[#161D18]">
                        Password
                      </label>
                      <div className="relative">
                        <input
                          id="account-signup-password"
                          required
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimum 6 characters"
                          className="w-full px-3.5 py-2.5 pr-10 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#556157] hover:text-[#161D18] cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    <label className="block space-y-1.5 text-xs">
                      <span className="font-medium text-[#161D18]">Confirm Password</span>
                      <input
                        required
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {authBusy ? 'Please wait...' : 'Create Customer Account'}
                    </button>
                  </form>

                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-[#E1E5DD]" />
                    <span className="px-3 text-xs text-[#6B766C]">or continue with</span>
                    <div className="flex-grow border-t border-[#E1E5DD]" />
                  </div>

                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={handleGoogleAuth}
                    className="w-full py-2.5 px-5 text-sm font-medium text-[#161D18] bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] disabled:opacity-50 transition-colors cursor-pointer inline-flex items-center justify-center gap-2.5"
                  >
                    <Mail className="w-4 h-4 text-[#1A3A2A]" aria-hidden="true" />
                    <span>Continue with Google</span>
                  </button>

                  <div className="pt-4 border-t border-[#E1E5DD] text-center text-xs text-[#556157]">
                    Already have a customer account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setAuthNotice(null);
                      }}
                      className="font-semibold text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer"
                    >
                      Customer Login
                    </button>
                  </div>
                </>
              )}

              {authMode === 'forgot' && (
                <form onSubmit={handleForgotSubmit} className="space-y-4">
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-medium text-[#161D18]">Registered Email Address</span>
                    <input
                      required
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    <KeyRound className="w-4 h-4" aria-hidden="true" />
                    <span>{authBusy ? 'Sending Reset Link...' : 'Send Password Reset Link'}</span>
                  </button>
                </form>
              )}

              {authMode === 'distributor-forgot' && (
                <form onSubmit={handleDistributorForgotSubmit} className="space-y-4">
                  <label className="block space-y-1.5 text-xs">
                    <span className="font-medium text-[#161D18]">Registered Distributor Email</span>
                    <input
                      required
                      type="email"
                      autoComplete="email"
                      value={distEmail}
                      onChange={(e) => setDistEmail(e.target.value)}
                      placeholder="partner@example.com"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={distBusy}
                    className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    <KeyRound className="w-4 h-4" aria-hidden="true" />
                    <span>{distBusy ? 'Sending Reset Link...' : 'Send Password Reset Link'}</span>
                  </button>
                </form>
              )}

              {authMode === 'reset' && (
                <div className="space-y-4">
                  {resetCodeValid === null && (
                    <p className="text-xs text-[#556157]">Validating reset link...</p>
                  )}

                  {resetCodeValid === false && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearResetCode?.();
                        setAuthMode('forgot');
                        setAuthNotice(null);
                      }}
                      className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] transition-colors cursor-pointer"
                    >
                      Request a New Reset Link
                    </button>
                  )}

                  {resetCodeValid === true && (
                    <form onSubmit={handleConfirmResetSubmit} className="space-y-4">
                      <label className="block space-y-1.5 text-xs">
                        <span className="font-medium text-[#161D18]">New Password</span>
                        <div className="relative">
                          <input
                            required
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            minLength={6}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Minimum 6 characters"
                            className="w-full px-3.5 py-2.5 pr-10 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#556157] hover:text-[#161D18] cursor-pointer"
                          >
                            {showPassword ? (
                              <EyeOff className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <Eye className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </label>

                      <label className="block space-y-1.5 text-xs">
                        <span className="font-medium text-[#161D18]">Confirm New Password</span>
                        <input
                          required
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          minLength={6}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter your new password"
                          className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
                        />
                      </label>

                      <button
                        type="submit"
                        disabled={authBusy}
                        className="w-full py-3 px-5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        {authBusy ? 'Updating Password...' : 'Update Password'}
                      </button>
                    </form>
                  )}
                </div>
              )}

              <p className="text-center text-xs text-[#556157] pt-1">
                By continuing, you acknowledge our{' '}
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

            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white border border-[#E1E5DD] rounded-xl p-6 space-y-3">
                <p className="font-serif text-base font-semibold text-[#161D18]">
                  Ready to Browse Natural Wellness?
                </p>
                <p className="text-xs text-[#556157] leading-relaxed">
                  You can explore our organic, herbal, and Ayurvedic formulations anytime without
                  signing in first.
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
        )}
      </section>
    );
  }

  return (
    <section className="max-w-[1200px] mx-auto px-6 py-12 md:py-16 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#E1E5DD]">
        <div>
          <p className="text-xs font-medium tracking-wide text-[#556157] mb-1.5">My Account</p>
          <h1 className="font-serif text-3xl md:text-4xl font-semibold text-[#161D18]">
            Welcome, {userProfile?.displayName || user.displayName || 'Bliss Customer'}
          </h1>
          <p className="mt-1.5 font-mono text-xs text-[#556157] break-all">{user.email}</p>
        </div>

        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#8C2D23] border border-[#E7C3BE] bg-[#FDF3F2] rounded-lg hover:bg-[#FBE7E4] transition-colors cursor-pointer self-start md:self-auto"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>

      {!user.emailVerified && (
        <div className="bg-[#FFF9ED] border border-[#E6D1A7] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#6F4E11]">Email Verification Pending</p>
            <p className="text-xs text-[#7D5E22] leading-relaxed">
              Your customer email is registered and saved. Please click the verification link sent
              to your inbox before placing an online order.
            </p>
          </div>
          <button
            type="button"
            disabled={verifySent}
            onClick={handleResendVerification}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
          >
            {verifySent ? 'Verification Sent' : 'Resend Verification Email'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Saved Shipping Address & Contact Details */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-7 bg-white border border-[#E1E5DD] rounded-xl p-6 md:p-8 space-y-5"
        >
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#161D18]">
              Customer Profile &amp; Delivery Address
            </h2>
            <p className="mt-1 text-xs text-[#556157]">
              Used to prefill your contact and delivery address during checkout.
            </p>
          </div>

          {profileNotice && (
            <div
              className={`rounded-lg px-4 py-3 text-xs border ${
                profileNotice.type === 'error'
                  ? 'bg-[#FDF3F2] border-[#E7C3BE] text-[#8C2D23]'
                  : 'bg-[#F2F6F3] border-[#C7D2C5] text-[#1A3A2A]'
              }`}
            >
              {profileNotice.text}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1.5">
              <span className="font-medium text-[#161D18]">Full Name</span>
              <input
                required
                type="text"
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
              />
            </label>

            <label className="space-y-1.5">
              <span className="font-medium text-[#161D18]">Phone Number</span>
              <input
                type="tel"
                value={pPhone}
                onChange={(e) => setPPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
              />
            </label>
          </div>

          <label className="block space-y-1.5 text-xs">
            <span className="font-medium text-[#161D18]">Street Address / Apartment</span>
            <input
              type="text"
              value={pLine1}
              onChange={(e) => setPLine1(e.target.value)}
              placeholder="House / Flat No., Street, Locality"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1.5">
              <span className="font-medium text-[#161D18]">City</span>
              <input
                type="text"
                value={pCity}
                onChange={(e) => setPCity(e.target.value)}
                placeholder="Hyderabad"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
              />
            </label>

            <label className="space-y-1.5">
              <span className="font-medium text-[#161D18]">State</span>
              <input
                type="text"
                value={pState}
                onChange={(e) => setPState(e.target.value)}
                placeholder="Telangana"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1.5">
              <span className="font-medium text-[#161D18]">PIN / Postal Code</span>
              <input
                type="text"
                value={pPostal}
                onChange={(e) => setPPostal(e.target.value)}
                placeholder="500034"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
              />
            </label>

            <label className="space-y-1.5">
              <span className="font-medium text-[#161D18]">Country</span>
              <input
                type="text"
                value={pCountry}
                onChange={(e) => setPCountry(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A]"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={profileBusy}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {profileBusy ? 'Saving...' : 'Save Account Details'}
          </button>
        </form>

        {/* Quick Links & Orders */}
        <div className="lg:col-span-5 space-y-4">
          <button
            type="button"
            onClick={onOpenOrders}
            className="w-full bg-white border border-[#E1E5DD] rounded-xl p-5 text-left hover:border-[#1A3A2A]/50 transition-colors cursor-pointer flex items-center gap-4"
          >
            <div className="w-10 h-10 rounded-lg bg-[#F4F7F1] flex items-center justify-center text-[#1A3A2A] shrink-0">
              <FileText className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-['Poppins',sans-serif] text-sm font-semibold text-[#161D18]">
                My Orders &amp; Invoices
              </p>
              <p className="text-xs text-[#556157]">
                View order history, payment receipts, and printable invoices.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenTracking}
            className="w-full bg-white border border-[#E1E5DD] rounded-xl p-5 text-left hover:border-[#1A3A2A]/50 transition-colors cursor-pointer flex items-center gap-4"
          >
            <div className="w-10 h-10 rounded-lg bg-[#F4F7F1] flex items-center justify-center text-[#1A3A2A] shrink-0">
              <Truck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-['Poppins',sans-serif] text-sm font-semibold text-[#161D18]">
                Track Delivery
              </p>
              <p className="text-xs text-[#556157]">
                Follow shipment status and courier delivery milestones.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onGoShop}
            className="w-full bg-white border border-[#E1E5DD] rounded-xl p-5 text-left hover:border-[#1A3A2A]/50 transition-colors cursor-pointer flex items-center gap-4"
          >
            <div className="w-10 h-10 rounded-lg bg-[#F4F7F1] flex items-center justify-center text-[#1A3A2A] shrink-0">
              <ShoppingBag className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-['Poppins',sans-serif] text-sm font-semibold text-[#161D18]">
                Continue Shopping
              </p>
              <p className="text-xs text-[#556157]">
                Browse organic, herbal, and Ayurvedic wellness essentials.
              </p>
            </div>
          </button>

          {isDistributor && distributorProfile && onOpenDistributor && (
            <button
              type="button"
              onClick={onOpenDistributor}
              className="w-full bg-[#F4F7F1] border border-[#DCE4D8] rounded-xl p-5 text-left hover:border-[#1A3A2A]/50 transition-colors cursor-pointer flex items-center gap-4"
            >
              <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center text-[#1A3A2A] shrink-0">
                <Briefcase className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="font-['Poppins',sans-serif] text-sm font-semibold text-[#1A3A2A]">
                  Distributor Partner Portal
                </p>
                <p className="text-xs text-[#556157]">
                  View your partner code ({distributorProfile.distributorCode || 'Approved'}) &amp; KYC profile.
                </p>
              </div>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full bg-[#F4F7F1] border border-[#DCE4D8] rounded-xl p-5 text-left hover:border-[#1A3A2A]/50 transition-colors cursor-pointer flex items-center gap-4"
            >
              <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center text-[#1A3A2A] shrink-0">
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="font-['Poppins',sans-serif] text-sm font-semibold text-[#1A3A2A]">
                  Store Admin Dashboard
                </p>
                <p className="text-xs text-[#556157]">
                  Manage catalog products, stock levels, and order fulfillment.
                </p>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* Customer Orders & Tracking Overview */}
      <div className="bg-white border border-[#E1E5DD] rounded-xl p-6 md:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E1E5DD]">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#161D18]">
              Your Orders &amp; Tracking
            </h2>
            <p className="mt-1 text-xs text-[#556157]">
              Live tracking numbers and delivery updates for orders placed with your account.
            </p>
          </div>
          {orders.length > 0 && (
            <button
              type="button"
              onClick={onOpenOrders}
              className="text-xs font-semibold text-[#1A3A2A] hover:underline underline-offset-4 cursor-pointer self-start sm:self-auto"
            >
              View All Orders ({orders.length})
            </button>
          )}
        </div>

        {ordersLoading ? (
          <p className="text-xs text-[#556157] py-4">Loading your orders...</p>
        ) : orders.length === 0 ? (
          <div className="py-6 text-center space-y-2">
            <p className="text-sm font-medium text-[#161D18]">No orders placed yet</p>
            <p className="text-xs text-[#556157]">
              Once you place an order, its status, invoice, and tracking number will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E1E5DD]">
            {orders.slice(0, 5).map((order) => (
              <div
                key={order.id}
                className="py-4 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="font-mono text-sm font-semibold text-[#161D18]">
                      Order ID: {order.orderNumber}
                    </span>
                    {order.paymentStatus === 'verified' && order.invoiceNumber ? (
                      <span className="font-mono text-[#556157]">{order.invoiceNumber}</span>
                    ) : (
                      <span className="font-mono text-[#8A5300]">Invoice pending payment</span>
                    )}
                    <span className="font-medium text-[#1A3A2A]">
                      {order.deliveryStatus.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                    </span>
                    <span
                      className={`font-medium ${
                        order.paymentStatus === 'pending_verification'
                          ? 'text-[#8A5300]'
                          : order.paymentStatus === 'failed'
                            ? 'text-[#8C2D23]'
                            : 'text-[#1A3A2A]'
                      }`}
                    >
                      {order.paymentStatus === 'pending_verification'
                        ? 'Payment Pending Check'
                        : order.paymentStatus === 'failed'
                          ? 'Payment Failed'
                          : order.paymentStatus === 'verified'
                            ? 'Payment Verified'
                            : order.paymentStatus.replace(/_/g, ' ')}
                    </span>
                    <span className="font-mono font-semibold text-[#161D18] tabular-nums">
                      {formatCurrency(order.totalAmount, order.currency)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#556157]">
                    <span>
                      Tracking Number:{' '}
                      <span className="font-mono font-semibold text-[#1A3A2A]">
                        {order.trackingNumber || 'Pending dispatch'}
                      </span>
                    </span>
                    {order.trackingNumber && order.carrier && <span>{order.carrier}</span>}
                    {order.estimatedDelivery && (
                      <span>Est. Delivery: {order.estimatedDelivery}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenOrderTracking ? onOpenOrderTracking(order.orderNumber) : onOpenTracking()
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#161D18] border border-[#D4DBD1] rounded-lg hover:bg-[#F2F4F0] cursor-pointer"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Track</span>
                  </button>
                  {onOpenInvoice && order.paymentStatus === 'verified' && Boolean(order.invoiceNumber) && (
                    <button
                      type="button"
                      onClick={() => onOpenInvoice(order)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Invoice</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
