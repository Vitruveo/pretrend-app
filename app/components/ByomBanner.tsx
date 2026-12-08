'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAccount, useConfig, usePublicClient, useSwitchChain } from 'wagmi';
import { getAccount, getWalletClient } from 'wagmi/actions';
import { useConnectModal } from '@rainbow-me/rainbowkit';
import { BYOM_CHAIN_ID, buyByom, getByomStatus, toRef } from '@/lib/byom';

// BYOM (bring your own market) promo banner. Offer terms come from the PromoSale contract on BSC
// via getByomStatus(); nothing price-related is hard-coded. Spec: vitruveo-contracts
// integrations/pretrend/BYOM.md.

type Status = Awaited<ReturnType<typeof getByomStatus>>;
type Step = 'idle' | 'switching' | 'approving' | 'buying' | 'confirming' | 'done' | 'error';

// Purchases from this banner carry this ref in ByomPurchased, so they can be filtered by source.
const REF = toRef('pretrend.ai/banner') as `0x${string}`;

const SPORTS = ['Football', 'Basketball', 'Baseball', 'Hockey', 'NFL', 'NBA', 'AFL', 'Rugby', 'Formula 1', 'MMA', 'Handball', 'Volleyball'];

const usd = (n: number) =>
  '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const short = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;

const STEP_TEXT: Partial<Record<Step, string>> = {
  switching: 'Switch your wallet to BNB Smart Chain...',
  approving: 'Approve USDT in your wallet...',
  buying: 'Confirm the reservation in your wallet...',
  confirming: 'Waiting for confirmation on BNB Smart Chain...',
};

export default function ByomBanner() {
  const config = useConfig();
  const publicClient = usePublicClient({ chainId: BYOM_CHAIN_ID });
  const { address, isConnected, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { openConnectModal } = useConnectModal();

  const [status, setStatus] = useState<Status | null>(null);
  const [step, setStep] = useState<Step>('idle');
  const [message, setMessage] = useState('');
  const [txHash, setTxHash] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!publicClient) return;
    try {
      setStatus(await getByomStatus(publicClient, address));
    } catch {
      // Leave the last known state; the offer area shows placeholders until a read succeeds.
    }
  }, [publicClient, address]);

  useEffect(() => {
    load();
  }, [load]);

  const busy = step === 'switching' || step === 'approving' || step === 'buying' || step === 'confirming';

  const reserve = async () => {
    if (!isConnected || !address) {
      openConnectModal?.();
      return;
    }
    if (!publicClient) return;
    setMessage('');
    setTxHash(null);
    try {
      // Ask the wallet itself which chain it is on: wagmi's cached chain can disagree with the
      // connector (e.g. state says BSC while the wallet is still on Vitruveo), which makes
      // getWalletClient throw a chain-mismatch error.
      const connector = getAccount(config).connector;
      const walletChain = async () => (connector ? await connector.getChainId() : chainId);
      if ((await walletChain()) !== BYOM_CHAIN_ID) {
        setStep('switching');
        await switchChainAsync({ chainId: BYOM_CHAIN_ID });
        // Some wallets report the new chain a moment after the switch resolves.
        for (let i = 0; i < 20 && (await walletChain()) !== BYOM_CHAIN_ID; i++) {
          await new Promise((r) => setTimeout(r, 250));
        }
        if ((await walletChain()) !== BYOM_CHAIN_ID) throw new Error('Switch your wallet to BNB Smart Chain.');
      }
      const walletClient = await getWalletClient(config, { chainId: BYOM_CHAIN_ID });
      const r = await buyByom({
        publicClient,
        walletClient,
        account: address,
        markets: 1,
        ref: REF,
        onStatus: (s: string) => setStep(s as Step),
      });
      setTxHash(r.hash);
      setStep('done');
      setMessage(
        `Your market is reserved. ${r.vibeUnits || status?.vibeUnitsPerMarket || ''} VIBE will arrive on Vitruveo at ${short(address)} shortly.`,
      );
      load();
    } catch (e) {
      const err = e as { shortMessage?: string; message?: string };
      setStep('error');
      setMessage(err.shortMessage || err.message || 'The reservation did not go through.');
    }
  };

  const s = status;
  const discount = s?.discountOn && s.listPriceUsd > s.priceUsd;
  const pctOff = discount ? Math.round((1 - s!.priceUsd / s!.listPriceUsd) * 100) : 0;
  const active = !!s?.active;

  let note: React.ReactNode;
  if (busy) note = STEP_TEXT[step];
  else if (step === 'done' || step === 'error') note = message;
  else if (s && !active) note = 'Reservations are not open right now.';
  else if (discount) note = `Lock in ${usd(s!.priceUsd)} before the price goes to ${usd(s!.listPriceUsd)}`;
  else note = 'Pay in USDT on BNB Smart Chain';

  return (
    <div className="byom">
      <div className="byom-main">
        <div className="byom-brand">
          <div className="byom-brand-top">
            <span className="byom-mark">BYOM</span>
            <span className="byom-tag">
              <span className="byom-pill">Coming soon</span>
              <span className="byom-sub">Bring your<br />own market</span>
            </span>
          </div>
          <div className="byom-headline">Sports action is coming to Pretrend.</div>
        </div>

        <div className="byom-offer">
          <div className="byom-price">
            <div className="byom-label">{discount ? 'Launch offer' : 'Price'}</div>
            <div className="byom-price-row">
              {discount && <s className="byom-list">{usd(s!.listPriceUsd)}</s>}
              <span className="byom-now">{s ? usd(s.priceUsd) : <span className="byom-skel" aria-label="Loading price" />}</span>
            </div>
            {discount && (
              <div className="byom-deal">
                <span className="byom-badge">{pctOff}% off</span>
                <span>until BYOM launches this month</span>
              </div>
            )}
          </div>
          <div className="byom-rule" />
          <div className="byom-incl">
            <div className="byom-label">Included</div>
            <div className="byom-item">
              <span className="byom-num">{s ? s.vibeUnitsPerMarket : <span className="byom-skel is-sm" />}</span>
              <span><b>VIBE</b><br />included with your market</span>
            </div>
            <div className="byom-item">
              <span className="byom-num">5%</span>
              <span><b>Revenue share</b><br />of your market, for one year</span>
            </div>
          </div>
        </div>

        <div className="byom-cta">
          {(!s || active || step === 'done') && (
            <button type="button" className="byom-btn" onClick={reserve} disabled={!s || !active || busy}>
              {busy ? 'Working...' : 'Reserve your market'} <span aria-hidden="true">&rarr;</span>
            </button>
          )}
          <div className={`byom-note ${step === 'error' ? 'is-error' : ''} ${step === 'done' ? 'is-done' : ''}`} aria-live="polite">
            {note}
            {txHash && (
              <>
                {' '}
                <a href={`https://bscscan.com/tx/${txHash}`} target="_blank" rel="noopener noreferrer">View transaction</a>
              </>
            )}
          </div>
          {s && s.bought > 0 && step !== 'done' && (
            <div className="byom-note">
              {short(address!)} has reserved {s.bought} market{s.bought === 1 ? '' : 's'}.
            </div>
          )}
        </div>
      </div>

      <div className="byom-sports">
        <span className="byom-sports-label">12 sports</span>
        <span className="byom-sports-sep" aria-hidden="true">|</span>
        {SPORTS.map((sp, i) => (
          <span key={sp}>
            {sp}
            {i < SPORTS.length - 1 && <span className="byom-dot" aria-hidden="true"> &middot; </span>}
          </span>
        ))}
      </div>
    </div>
  );
}
