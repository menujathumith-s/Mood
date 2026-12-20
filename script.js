// =====================================================
// SMART MOOD APP - SUPABASE + RETURNING USER FLOW
// Requires Supabase JS v2 loaded before this file.
// =====================================================

const SUPABASE_URL = "https://fyfhuyrphfkxsqqhpdum.supabase.co";
const SUPABASE_KEY = "sb_publishable_d2Hnkk01UXvYxIi3Xw9IUA_vFZ4DKC9";

const moodDB = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentAuthUser = null;
let lockedEmailRecord = null;
let profileLookupPromise = null;
let profileLookupUserId = "";

// -----------------------------
// SMALL HELPERS
// -----------------------------
function calculateAgeFromDate(dateString) {
    if (!dateString) return NaN;

    const birth = new Date(dateString + "T00:00:00");
    if (Number.isNaN(birth.getTime())) return NaN;

    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();

    if (
        today.getMonth() < birth.getMonth() ||
        (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())
    ) {
        age--;
    }

    return age;
}

function formatBirthdayForInput(rawBirthday) {
    if (!rawBirthday) return "";
    return String(rawBirthday).slice(0, 10);
}

function normalizeEmail(value) {
    return String(value || "").trim().toLowerCase();
}

function showAuthError(prefix, error) {
    console.error(prefix, {
        name: error?.name,
        code: error?.code,
        message: error?.message,
        details: error?.details,
        hint: error?.hint,
        status: error?.status
    });
}

function isMissingSessionError(error) {
    return (
        error?.name === "AuthSessionMissingError" ||
        /auth session missing/i.test(String(error?.message || ""))
    );
}

async function getSafeAuthUser() {
    const { data: { session }, error: sessionError } = await moodDB.auth.getSession();
    if (sessionError) {
        if (isMissingSessionError(sessionError)) return null;
        throw sessionError;
    }

    if (!session) return null;

    const { data, error } = await moodDB.auth.getUser();
    if (error) {
        if (isMissingSessionError(error)) return null;
        throw error;
    }

    return data?.user || null;
}

// For a returning user, lock name and birthday too.
// The email is locked whenever an authenticated session exists.
function setSlide1State(profileLocked = false) {
    const nameInput = document.getElementById("nameInput");
    const emailInput = document.getElementById("emailInput");
    const dobInput = document.getElementById("birthdayInput");
    const changeButton = document.getElementById("changeAccountBtn");

    if (nameInput) nameInput.disabled = profileLocked;
    if (dobInput) dobInput.disabled = profileLocked;
    if (emailInput) emailInput.disabled = Boolean(currentAuthUser);

    if (changeButton) {
        changeButton.hidden = !currentAuthUser;
    }
}

function clearSlide2Profile() {
    document.querySelectorAll('input[name="gender"], input[name="type"]').forEach((el) => {
        el.checked = false;
    });

    const jobSelect = document.getElementById("job");
    if (jobSelect) jobSelect.selectedIndex = 0;

    const moodSelect = document.getElementById("mood");
    if (moodSelect) {
        moodSelect.value = "";
        if (moodSelect.value !== "") moodSelect.selectedIndex = -1;
    }
}

function setSlide2Locked(locked) {
    document.querySelectorAll('input[name="gender"], input[name="type"]').forEach((el) => {
        el.disabled = locked;
    });

    const jobSelect = document.getElementById("job");
    if (jobSelect) {
        const selectedType = document.querySelector('input[name="type"]:checked')?.value;
        jobSelect.disabled = locked || selectedType !== "worker";
    }
}

function applySlide2Record(savedUser) {
    if (!savedUser) {
        clearSlide2Profile();
        setSlide2Locked(false);
        return false;
    }

    const savedGender = String(savedUser.gender || "").trim().toLowerCase();
    const savedType = String(savedUser.user_type || "").trim().toLowerCase();

    const genderRadio = document.querySelector(
        `input[name="gender"][value="${savedGender}"]`
    );
    const typeRadio = document.querySelector(
        `input[name="type"][value="${savedType}"]`
    );

    if (!genderRadio || !typeRadio) {
        clearSlide2Profile();
        setSlide2Locked(false);
        return false;
    }

    genderRadio.checked = true;
    typeRadio.checked = true;

    // Returning users must choose a fresh mood on every visit.
    const moodSelect = document.getElementById("mood");
    if (moodSelect) {
        moodSelect.value = "";
        if (moodSelect.value !== "") moodSelect.selectedIndex = -1;
    }

    const jobSelect = document.getElementById("job");
    if (jobSelect) {
        if (savedType === "worker" && savedUser.occupation) {
            const occupation = String(savedUser.occupation).trim();
            const matchingOption = Array.from(jobSelect.options).find((option) =>
                option.value.trim() === occupation || option.text.trim() === occupation
            );
            if (matchingOption) jobSelect.value = matchingOption.value;
        } else if (savedType === "student") {
            jobSelect.selectedIndex = 0;
        }
    }

    setSlide2Locked(true);
    return true;
}

// -----------------------------
// LOAD A PROFILE USING AUTH USER ID
// RLS must allow SELECT only where user_id = auth.uid().
// -----------------------------
async function lookupUserById(user) {
    if (!user?.id) {
        throw new Error("No authenticated user ID was available.");
    }

    if (profileLookupPromise && profileLookupUserId === user.id) {
        return profileLookupPromise;
    }

    profileLookupUserId = user.id;
    const request = (async () => {
        const { data, error } = await moodDB
            .from("mood_submissions")
            .select("id, user_id, name, email, birthday, dob, age, gender, user_type, occupation, mood")
            .eq("user_id", user.id)
            .order("id", { ascending: false })
            .limit(1);

        if (error) {
            showAuthError("SUPABASE PROFILE READ FAILED:", error);
            throw error;
        }

        if (!data || data.length === 0) {
            lockedEmailRecord = null;
            setSlide1State(false);
            clearSlide2Profile();
            setSlide2Locked(false);
            return null;
        }

        const rawRecord = data[0];
        const savedUser = {
            ...rawRecord,
            gender: String(rawRecord.gender || "").trim().toLowerCase(),
            user_type: String(rawRecord.user_type || "").trim().toLowerCase()
        };

        lockedEmailRecord = savedUser;

        const nameInput = document.getElementById("nameInput");
        const emailInput = document.getElementById("emailInput");
        const dobInput = document.getElementById("birthdayInput");
        const formattedDob = formatBirthdayForInput(savedUser.birthday || savedUser.dob);

        if (nameInput) nameInput.value = savedUser.name || "";
        if (emailInput) emailInput.value = normalizeEmail(user.email || savedUser.email);
        if (dobInput) dobInput.value = formattedDob;

        setSlide1State(Boolean(savedUser.name && formattedDob));
        return savedUser;
    })();

    profileLookupPromise = request;
    try {
        return await request;
    } finally {
        if (profileLookupPromise === request) {
            profileLookupPromise = null;
            profileLookupUserId = "";
        }
    }
}

async function syncAuthenticatedState(user) {
    currentAuthUser = user || null;
    const emailInput = document.getElementById("emailInput");

    if (!currentAuthUser) {
        lockedEmailRecord = null;
        setSlide1State(false);
        return null;
    }

    if (emailInput) emailInput.value = normalizeEmail(currentAuthUser.email);
    setSlide1State(false);

    const savedUser = await lookupUserById(currentAuthUser);
    localStorage.removeItem("mood_pending_email");
    return savedUser;
}

// -----------------------------
// EMAIL OTP SIGN-IN
// -----------------------------
async function sendSignInLink(email) {
    try {
        localStorage.setItem("mood_pending_email", email);

        const redirectUrl = window.location.origin + window.location.pathname;
        const { error } = await moodDB.auth.signInWithOtp({
            email,
            options: {
                emailRedirectTo: redirectUrl,
                shouldCreateUser: true
            }
        });

        if (error) throw error;

        alert("A sign-in link has been sent to " + email + ". Open that email, click the link, then return to this app.");
        return true;
    } catch (error) {
        showAuthError("EMAIL SIGN-IN LINK FAILED:", error);
        alert("Could not send the sign-in link: " + (error.message || "Unknown error"));
        return false;
    }
}

// -----------------------------
// CHANGE ACCOUNT / SIGN OUT
// -----------------------------
async function changeAccount() {
    try {
        const { error } = await moodDB.auth.signOut();
        if (error) throw error;

        currentAuthUser = null;
        lockedEmailRecord = null;
        localStorage.removeItem("mood_pending_email");

        const nameInput = document.getElementById("nameInput");
        const emailInput = document.getElementById("emailInput");
        const dobInput = document.getElementById("birthdayInput");

        if (nameInput) nameInput.value = "";
        if (emailInput) emailInput.value = "";
        if (dobInput) dobInput.value = "";

        setSlide1State(false);
        clearSlide2Profile();
        setSlide2Locked(false);

        if (emailInput) emailInput.focus();
    } catch (error) {
        showAuthError("SIGN OUT FAILED:", error);
        alert("Could not change account. Please check the browser console.");
    }
}

// -----------------------------
// NEXT BUTTON / SLIDE 1 -> SLIDE 2
// -----------------------------
async function nextSlide() {
    const emailInput = document.getElementById("emailInput");
    const nameInput = document.getElementById("nameInput");
    const dobInput = document.getElementById("birthdayInput");

    const email = normalizeEmail(emailInput?.value);
    const emailCheck = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!email || !emailCheck.test(email)) {
        alert("Please enter a valid email address.");
        return;
    }

    try {
        const user = await getSafeAuthUser();

        if (!user) {
            currentAuthUser = null;
            setSlide1State(false);
            await sendSignInLink(email);
            return;
        }

        const authenticatedEmail = normalizeEmail(user.email);
        if (authenticatedEmail !== email) {
            alert(
                "You are signed in as " + authenticatedEmail + ". Click Change account, then sign in with " + email + "."
            );
            return;
        }

        currentAuthUser = user;
        setSlide1State(false);

        const savedUser = await lookupUserById(user);

        const name = String(nameInput?.value || "").trim();
        const dob = String(dobInput?.value || "");

        if (!name || !dob) {
            alert("Please enter your name and birthday.");
            return;
        }

        const age = calculateAgeFromDate(dob);
        if (!Number.isFinite(age) || age < 13 || age > 75) {
            alert("Age must be 13 or above and 75 or below.");
            return;
        }

        let ageDescription = "";
        if (age < 21) ageDescription = "a teenager";
        else if (age < 35) ageDescription = "young";
        else if (age < 55) ageDescription = "middle-age";
        else ageDescription = "old";

        let firstName = name.split(" ")[0];
        firstName = firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase();

        document.getElementById("welcomeText").innerText = "Hi " + firstName + " !";
        document.getElementById("ageText").innerText =
            "ohh... you are " + ageDescription + " ( " + age + " years old ! )";

        const isReturning = Boolean(savedUser && applySlide2Record(savedUser));

        if (!isReturning) {
            setSlide2Locked(false);
            document.getElementById("fillText").innerText =
                "If you want to upgrade, Please fill these blanks " + firstName + "....";
        } else {
            document.getElementById("fillText").innerText =
                "Welcome back " + firstName + "! Your details are locked — just select your Mood.";
        }

        document.getElementById("slide1").classList.remove("active");
        document.getElementById("slide2").classList.add("active");

        if (isReturning) document.getElementById("mood")?.focus();
    } catch (error) {
        showAuthError("NEXT SLIDE / PROFILE LOOKUP FAILED:", error);
        alert(
            "I couldn't load your saved profile. Check the browser Console and your Supabase SELECT policy. Error: " +
            (error.message || "Unknown error")
        );
    }
}

// -----------------------------
// SAVE MOOD SUBMISSION
// -----------------------------
async function saveToDatabase() {
    try {
        const user = await getSafeAuthUser();

        if (!user) {
            currentAuthUser = null;
            setSlide1State(false);
            alert("Please sign in first using the email link.");
            return;
        }

        currentAuthUser = user;

        const email = normalizeEmail(document.getElementById("emailInput")?.value);
        if (normalizeEmail(user.email) !== email) {
            alert("The signed-in account does not match the email on Slide 1. Please change account and sign in again.");
            return;
        }

        const gender = document.querySelector('input[name="gender"]:checked')?.value;
        const type = document.querySelector('input[name="type"]:checked')?.value;
        const mood = document.getElementById("mood")?.value;

        if (!gender || !type) {
            alert("Please select your gender and type.");
            return;
        }
        if (!mood) {
            alert("Please select your mood.");
            return;
        }

        const birthday = document.getElementById("birthdayInput")?.value;
        const name = String(document.getElementById("nameInput")?.value || "").trim();

        if (!name || !email || !birthday) {
            alert("Your profile details are incomplete. Please check Slide 1.");
            return;
        }

        const userData = {
            user_id: user.id,
            name,
            email,
            birthday,
            age: calculateAgeFromDate(birthday),
            gender,
            user_type: type,
            occupation: type === "student"
                ? "Student"
                : document.getElementById("job").value,
            mood
        };

        console.log("AUTH USER ID:", user.id);
        console.log("DATABASE PAYLOAD:", userData);

        const { error } = await moodDB
            .from("mood_submissions")
            .insert([userData]);

        if (error) throw error;

        console.log("Successfully saved user ID:", userData.user_id);
        showResult();
    } catch (error) {
        showAuthError("DATABASE INSERT FAILED:", error);
        alert(
            "Your mood could not be saved. Check the browser Console and your Supabase INSERT policy. Error: " +
            (error.message || "Unknown error")
        );
    }
}

// -----------------------------
// PAGE STARTUP
// -----------------------------
window.addEventListener("DOMContentLoaded", async () => {
    const video = document.getElementById("bv");
    if (video) {
        const startVideo = () => {
            video.playbackRate = 0.7;
            video.play().catch(() => {});
        };

        if (video.readyState >= 2) startVideo();
        else video.addEventListener("loadeddata", startVideo, { once: true });
    }

    const emailInput = document.getElementById("emailInput");
    const pendingEmail = localStorage.getItem("mood_pending_email");

    moodDB.auth.onAuthStateChange(async (event, session) => {
        if (event === "SIGNED_OUT") {
            currentAuthUser = null;
            lockedEmailRecord = null;
            setSlide1State(false);
            return;
        }

        if (session?.user && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED")) {
            try {
                await syncAuthenticatedState(session.user);
            } catch (error) {
                showAuthError("AUTH STATE SYNC FAILED:", error);
            }
        }
    });

    try {
        const { data: { session }, error } = await moodDB.auth.getSession();
        if (error) throw error;

        if (session?.user) {
            const savedUser = await syncAuthenticatedState(session.user);
            if (savedUser) {
                console.log("Returning user profile loaded:", savedUser.user_id);
            } else {
                console.log("Authenticated user has no saved mood profile yet.");
            }
        } else {
            if (emailInput && pendingEmail) emailInput.value = pendingEmail;
            setSlide1State(false);
            console.log("No authenticated session. User must request an email sign-in link.");
        }
    } catch (error) {
        showAuthError("SUPABASE SESSION / STARTUP FAILED:", error);
    }

    if (emailInput) {
        emailInput.addEventListener("blur", async () => {
            if (!currentAuthUser) return;

            const typedEmail = normalizeEmail(emailInput.value);
            if (typedEmail !== normalizeEmail(currentAuthUser.email)) return;

            try {
                await lookupUserById(currentAuthUser);
            } catch (error) {
                showAuthError("EMAIL PROFILE LOOKUP FAILED:", error);
            }
        });
    }

    toggleJob();
});

function toggleJob() {
    const job = document.getElementById("job");
    const type = document.querySelector('input[name="type"]:checked')?.value;
    if (job) job.disabled = type !== "worker";
}

function showResult() {
    const gender = document.querySelector('input[name="gender"]:checked')?.value;
    const type = document.querySelector('input[name="type"]:checked')?.value;
    const mood = document.getElementById("mood").value;
    const job = document.getElementById("job").value;

    if (!gender || !type) {
        alert("Select all options");
        return;
    }
    if (!mood) {
        alert("Please select your mood.");
        return;
    }

    let suggestion = "";
    let bg = "";
    let jobs = "";

    if (mood === "Happy😃") {
        if (gender === "male") {
            suggestion = "Go outside and enjoy nature 🌳";
            bg = "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee";
            const sound = document.getElementById("slideha");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Listen to the music and create a dance";
            bg = "https://images.unsplash.com/photo-1586500036706-41963de24d8b";
            const sound = document.getElementById("slidehaw");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    } else if (mood === "Sad😥") {
        if (gender === "male") {
            suggestion = "Listen to music🎵 or watch a movie🎬";
            bg = "https://images.unsplash.com/photo-1492724441997-5dc865305da7";
            const sound = document.getElementById("slidesa");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Get comfort from close friends or someone u trust 🙏";
            bg = "https://images.unsplash.com/photo-1635777201262-dc3ee94989fe";
            const sound = document.getElementById("slidesaw");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    } else if (mood === "Angry😡") {
        if (gender === "male") {
            suggestion = "Take deep breaths and relax 😌";
            bg = "https://images.unsplash.com/photo-1507525428034-b723cf961d3e";
            const sound = document.getElementById("slidean");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Get time to cool down and control yourself 😌";
            bg = "https://images.unsplash.com/photo-1767844075709-457613db5747";
            const sound = document.getElementById("slideanw");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    } else if (mood === "Frustration😔") {
        if (gender === "male") {
            suggestion = "Forget past, live at present with fixing your mistakes 😎";
            bg = "https://wallpaperaccess.com/full/2859272.jpg";
            const sound = document.getElementById("slidefr");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Forget past, live at present with fixing your mistakes";
            bg = "https://wallpaperaccess.com/full/2859272.jpg";
            const sound = document.getElementById("slidefrw");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    } else if (mood === "Thinking🤔") {
        if (gender === "male") {
            suggestion = "Think about new things not past 🙄";
            bg = "https://plus.unsplash.com/premium_photo-1719943510748-4b4354fbcf56";
            const sound = document.getElementById("slideth");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Think about new things not others 🧐";
            bg = "https://plus.unsplash.com/premium_photo-1719943510748-4b4354fbcf56";
            const sound = document.getElementById("slidethw");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    } else if (mood === "Normal🙂") {
        if (gender === "male") {
            suggestion = "Do what your brain says 😏";
            bg = "https://images.unsplash.com/photo-1426604966848-d7adac402bff";
            const sound = document.getElementById("slideno");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Do what your brain says 🙂";
            bg = "https://images.unsplash.com/photo-1790939103749-dcae199a247d";
            const sound = document.getElementById("slidenow");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    } else {
        if (gender === "male") {
            suggestion = "Take a rest and recharge 😴";
            bg = "https://images.unsplash.com/photo-1519681393784-d120267933ba";
            const sound = document.getElementById("slideti");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        } else {
            suggestion = "Take rest and recharge 😴";
            bg = "https://images.unsplash.com/photo-1519681393784-d120267933ba";
            const sound = document.getElementById("slidetiw");
            if (sound) { sound.currentTime = 0; sound.volume = 0.5; sound.play(); }
        }
    }

    if (job === "Engineer⛏️") jobs = gender === "male" ? "👷" : "👷‍♀️";
    else if (job === "Doctor🩺") jobs = gender === "male" ? "🧑‍⚕️" : "👩‍⚕️";
    else if (job === "Businessman💸") jobs = gender === "male" ? "🧑‍💼" : "👩‍💼";
    else if (job === "Programmer💻") jobs = gender === "male" ? "🧑‍💻" : "👩‍💻";
    else if (job === "Scientist🌄") jobs = gender === "male" ? "🧑‍🔬" : "👩‍🔬";
    else if (job === "Musician🎶") jobs = gender === "male" ? "🎛️🎸" : "🎙️🎻";
    else jobs = "";

    if (type === "student") {
        suggestion += "\n\tAlso focus on your studies 📚";
    } else {
        suggestion += "\n\tAlso focus on your work " + jobs;
    }

    if (gender === "male") {
        suggestion += "\n \n     good luck bro 👊 !";
    } else {
        suggestion += "\n\n      good luck sis 🤙 !";
    }

    const name = document.getElementById("nameInput").value.trim();
    const parts = name.split(" ");
    let firstName = parts[0] || "";
    let lastName = parts[1] || "...";

    firstName = firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase();

    document.getElementById("resultTitle").innerText = "Hello " + firstName + " " + lastName;
    document.getElementById("resultText").innerText = suggestion;
    document.getElementById("slide3").style.backgroundImage = `url(${bg})`;

    document.getElementById("slide2").classList.remove("active");
    document.getElementById("slide3").classList.add("active");

    sendEmail(suggestion);
}

function sendEmail(suggestion) {
    const name = document.getElementById("nameInput").value.trim();
    const email = document.getElementById("emailInput").value.trim().toLowerCase();
    const message = suggestion || document.getElementById("resultText").innerText;

    if (!name || !email) {
        alert("Please fill all fields");
        return;
    }

    emailjs.send("service_eigjzqs", "template_nr2m2nb", {
        to_email: email,
        from_name: "Mo0d😎",
        message: message,
        name: name
    }).catch((error) => {
        console.error("EmailJS send failed:", error);
    });
}
