import { supabase } from './supabase.js';

(function() {
    
    const SITE_URL = "https://www.amandata.com.ng";

    const scene = document.getElementById('scene');
    const liquid = document.getElementById('liquid');
    const brand = document.getElementById('brand');
    const loaderLogo = document.getElementById('loaderLogo');
    const bg = document.getElementById('bg');
    const appContainer = document.getElementById('appContainer');

    const refLinkElement = document.getElementById('referral_link');
    const refCodeElement = document.getElementById('referral_code');
    const btnCopyLink = document.getElementById('btnCopyLink');
    const btnCopyCode = document.getElementById('btnCopyCode');
    const qrContainer = document.getElementById('qrcode');

    const toastContainer = document.getElementById('toastContainer');
    const toastIcon = document.getElementById('toastIcon');
    const toastMessage = document.getElementById('toastMessage');

    const sessionTokenString = localStorage.getItem('puredata_user_session');

    setTimeout(() => {
        liquid.classList.add('fill');
    }, 400);

    function showToast(message, isSuccess = true) {
        toastMessage.textContent = message;
        toastIcon.className = isSuccess
            ? "fa-solid fa-circle-check toast-icon success"
            : "fa-solid fa-circle-exclamation toast-icon error";
        toastContainer.classList.add('active');
        setTimeout(() => {
            toastContainer.classList.remove('active');
        }, 3000);
    }

    function hideLoader() {
        liquid.style.transition = 'height 1.8s cubic-bezier(0.4, 0, 0.2, 1)';
        liquid.style.height = '0%';
        brand.classList.add('hide');
        loaderLogo.classList.add('hide');
        bg.classList.add('show');
        setTimeout(() => {
            scene.classList.add('hidden');
            appContainer.classList.add('ready');
        }, 600);
    }

   
    function buildReferralLink(savedLink, code) {
        if (savedLink && savedLink.startsWith(SITE_URL)) {
            return savedLink;
        }
        return `${SITE_URL}/register/ref/${encodeURIComponent(code)}`;
    }

    function copyText(text, successMessage, errorMessage) {
       
        const fallbackCopy = () => {
            const area = document.createElement('textarea');
            area.value = text;
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            const done = document.execCommand('copy');
            area.remove();
            showToast(done ? successMessage : errorMessage, done);
        };

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text)
                .then(() => showToast(successMessage))
                .catch(fallbackCopy);
        } else {
            fallbackCopy();
        }
    }

    async function initializeReferralSystem() {
        let activeSession = null;
        try {
            activeSession = JSON.parse(sessionTokenString);
        } catch (e) {}

        if (!activeSession || !activeSession.id) {
            localStorage.removeItem('puredata_user_session');
            window.location.replace('register.html');
            return;
        }

        const userUUID = activeSession.id;
        let referralCode = "";
        let savedLink = "";

        try {
            const { data: profiles, error } = await supabase
                .from('user_profiles')
                .select('user_data')
                .eq('id', userUUID);

            if (error) throw error;

            if (!profiles || profiles.length === 0) {
                localStorage.removeItem('puredata_user_session');
                window.location.replace('register.html');
                return;
            }

            const profileData = profiles[0].user_data || {};
            referralCode = profileData.referral_code || "";
            savedLink = profileData.referral_link || "";

            if (referralCode) {
                localStorage.setItem('puredata_user_ref_code', referralCode);
                localStorage.setItem('puredata_user_ref_link', savedLink);
                localStorage.setItem('puredata_user_uuid', userUUID);
            }

        } catch (err) {
            console.error("referral sync error", err);

           
            if (localStorage.getItem('puredata_user_uuid') === userUUID) {
                referralCode = localStorage.getItem('puredata_user_ref_code') || "";
                savedLink = localStorage.getItem('puredata_user_ref_link') || "";
            }

            if (!referralCode) {
                showToast("Failed to sync your profile. Try again.", false);
                hideLoader();
                return;
            }
        }

        if (!referralCode) {
            showToast("No referral code found on your account.", false);
            hideLoader();
            return;
        }

        const finalReferralUrl = buildReferralLink(savedLink, referralCode);

        refCodeElement.textContent = referralCode;
        refLinkElement.textContent = finalReferralUrl;

        btnCopyLink.addEventListener('click', () => {
            copyText(finalReferralUrl, "Referral Link copied successfully!", "Unable to copy link.");
        });

        btnCopyCode.addEventListener('click', () => {
            copyText(referralCode, "Referral Code copied successfully!", "Unable to copy code.");
        });

        try {
            qrContainer.innerHTML = "";
            new QRCode(qrContainer, {
                text: finalReferralUrl,
                width: 140,
                height: 140,
                colorDark: "#0f172a",
                colorLight: "#ffffff",
                correctLevel: QRCode.CorrectLevel.H
            });
        } catch (e) {
            console.error("QR error", e);
        }

        setTimeout(hideLoader, 2200);
    }

    
    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', initializeReferralSystem);
    } else {
        initializeReferralSystem();
    }
})();
