class UI {
    constructor() {
        
        this.screens = {
            landing: KanyeUtils.safeQuerySelector('#landing-screen'),
            comparison: KanyeUtils.safeQuerySelector('#comparison-screen'),
            results: KanyeUtils.safeQuerySelector('#results-screen')
        };
        
        // Initialize YouTube preview system
        this.youtubePreview = null;
        
        // Track achieved milestones
        this.achievedMilestones = new Set();
        this.readyAnnounced = new Set();  // modes whose results-ready notification has been shown

        // Progress bar copy and thresholds for the current mode (see setProgressMode)
        this.progress = UI.PROGRESS_MODES.songs;
        
        // Validate screens exist
        const screenValidation = KanyeUtils.validateElements(this.screens, true);
        if (!screenValidation.isValid) {
            throw new Error(`Required screens not found: ${screenValidation.missing.join(', ')}`);
        }

        // Optional screens (absent from the unit test DOM)
        const tierListScreen = document.getElementById('tier-list-screen');
        if (tierListScreen) this.screens.tierList = tierListScreen;
        const albumResultsScreen = document.getElementById('album-results-screen');
        if (albumResultsScreen) this.screens.albumResults = albumResultsScreen;
        
        this.elements = {
            startButton: document.getElementById('start-ranking'),
            skipButton: document.getElementById('skip-comparison'),
            showResultsButton: document.getElementById('show-results'),
            restartButton: document.getElementById('restart'),
            exportSongsImageButton: document.getElementById('export-songs-image'),
            exportAlbumsImageButton: document.getElementById('export-albums-image'),
            
            currentComparison: document.getElementById('current-comparison'),
            progressFill: document.getElementById('progress-fill'),
            completedComparisons: document.getElementById('completed-comparisons'),
            
            songCards: {
                a: {
                    container: document.getElementById('song-a'),
                    albumArt: document.getElementById('album-art-a'),
                    title: document.getElementById('song-title-a'),
                    album: document.getElementById('album-name-a'),
                    year: document.getElementById('year-a'),
                    previewBtn: document.getElementById('preview-a'),
                    youtubeLink: document.getElementById('youtube-a'),
                    chooseBtn: document.getElementById('choose-a')
                },
                b: {
                    container: document.getElementById('song-b'),
                    albumArt: document.getElementById('album-art-b'),
                    title: document.getElementById('song-title-b'),
                    album: document.getElementById('album-name-b'),
                    year: document.getElementById('year-b'),
                    previewBtn: document.getElementById('preview-b'),
                    youtubeLink: document.getElementById('youtube-b'),
                    chooseBtn: document.getElementById('choose-b')
                }
            },
            
            topSongs: document.getElementById('top-songs'),
            topAlbums: document.getElementById('top-albums'),
            
            audioPlayer: document.getElementById('audio-player'),
            exportCanvas: document.getElementById('export-canvas'),
            
            overlay: document.getElementById('overlay'),
            overlayMessage: document.getElementById('overlay-message')
        };
        
        this.currentlyPlaying = null;
        
        // Validate critical elements
        this.validateElements();
        
        // Initialize YouTube preview after a delay
        setTimeout(() => {
            if (typeof YouTubePreview !== 'undefined') {
                this.youtubePreview = new YouTubePreview();
            }
        }, 1000);
    }
    
    validateElements() {
        const criticalElements = {
            startButton: this.elements.startButton,
            currentComparison: this.elements.currentComparison,
            progressFill: this.elements.progressFill,
            songCardA: this.elements.songCards?.a?.container,
            songCardB: this.elements.songCards?.b?.container
        };
        
        const validation = KanyeUtils.validateElements(criticalElements);
        
        if (!validation.isValid) {
            console.warn('Missing UI elements:', validation.missing);
        }
        
        return validation.isValid;
    }
    
    showScreen(screenName) {
        
        if (!this.screens[screenName]) {
            return;
        }
        
        // Hide all screens
        Object.values(this.screens).forEach(screen => {
            if (screen) {
                screen.style.display = 'none';
                screen.classList.remove('active');
            }
        });
        
        // Show the requested screen
        this.screens[screenName].style.display = 'block';
        this.screens[screenName].classList.add('active');

        // Lets Clarity recordings be filtered by landing / comparison / results
        window.clarity?.('set', 'screen', screenName);
        
        // Safari fix: Force progress bar initialization when showing comparison screen
        if (screenName === 'comparison') {
            setTimeout(() => {
                const progressFill = document.getElementById('progress-fill');
                const progressIndicator = document.getElementById('progress-indicator');
                if (progressFill && progressIndicator) {
                    // Force Safari to recognize the elements
                    const currentWidth = progressFill.style.width || '0%';
                    const currentLeft = progressIndicator.style.left || '0%';
                    
                    // Force reflow
                    progressFill.style.display = 'none';
                    progressIndicator.style.display = 'none';
                    void progressFill.offsetHeight;
                    void progressIndicator.offsetHeight;
                    progressFill.style.display = '';
                    progressIndicator.style.display = '';
                    
                    // Reapply values
                    progressFill.style.width = currentWidth;
                    progressIndicator.style.left = currentLeft;
                }
            }, 50);
        }
        
        // Handle auto-scroll on mobile
        if (window.innerWidth <= 768) {
            setTimeout(() => {
                if (screenName === 'comparison') {
                    const firstCard = document.querySelector('#song-a');
                    if (firstCard) {
                        const header = document.querySelector('.comparison-header');
                        const headerHeight = header ? header.offsetHeight : 0;
                        window.scrollTo({ top: headerHeight + 10, behavior: 'smooth' });
                    }
                } else if (screenName === 'results') {
                    const hallOfFame = document.querySelector('.results-header h1');
                    if (hallOfFame) {
                        hallOfFame.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                }
            }, 100);
        }
        
        // Handle back button visibility
        const backButton = document.getElementById('back-button');
        if (backButton) {
            const isMobile = window.innerWidth <= 768;
            // Hide back button on landing and results screens
            if (screenName === 'landing' || screenName === 'results' || screenName === 'tierList' || screenName === 'albumResults') {
                backButton.classList.remove('visible');
            } else if (screenName === 'comparison' && window.kanyeApp?.backButton) {
                // On mobile, only show back button after at least 2 comparisons
                const minHistory = isMobile ? 2 : 1;
                if (window.kanyeApp.backButton.history.length >= minHistory) {
                    backButton.classList.add('visible');
                }
            }
        }
    }
    
    updateProgressBar(current, total, completedComparisons = null) {
        // Update comparison count
        this.elements.currentComparison.textContent = current;
        
        // Safari fix: Force DOM update
        if (window.safari || /^((?!chrome|android).)*safari/i.test(navigator.userAgent)) {
            // Force Safari to recognize the text change
            this.elements.currentComparison.style.display = 'none';
            void this.elements.currentComparison.offsetHeight;
            this.elements.currentComparison.style.display = '';
        }
        
        // Update milestone progress
        this.updateMilestoneProgress(current);
        
        // Update show results button based on completed comparisons
        this.updateShowResultsButton(completedComparisons !== null ? completedComparisons : current);
    }
    
    // Swaps the milestone labels, unlock count and button copy between song and album mode
    setProgressMode(mode) {
        this.progress = UI.PROGRESS_MODES[mode] || UI.PROGRESS_MODES.songs;
        this.achievedMilestones.clear();
        const max = this.progress.milestones[this.progress.milestones.length - 1];
        document.querySelectorAll('.milestone').forEach((elem, index) => {
            if (index === 0) return;
            const value = this.progress.milestones[index];
            // milestone-progress.css positions by data-value, so place markers from their value instead
            elem.style.left = `${(value / max) * 100}%`;
            const label = elem.querySelector('.milestone-number');
            if (label) label.textContent = index === this.progress.milestones.length - 1 ? `${value}+` : String(value);
        });
        const btnText = this.elements.showResultsButton?.querySelector('.btn-text');
        if (btnText) btnText.textContent = this.progress.doneLabel;
    }

    updateMilestoneProgress(current) {
        const { unlockAt, milestones, prize, readyName } = this.progress;
        const maxMilestone = milestones[milestones.length - 1];
        const [, , solidAt] = milestones;
        
        // Calculate progress percentage (capped at 100)
        const progressPercentage = Math.min((current / maxMilestone) * 100, 100);
        const progressFill = document.getElementById('progress-fill');
        const progressIndicator = document.getElementById('progress-indicator');
        
        if (progressFill) {
            // Safari fix: Remove and re-add the width to force update
            progressFill.style.width = '';
            // Force layout recalculation
            void progressFill.offsetWidth;
            progressFill.style.width = `${progressPercentage}%`;
            // Force Safari repaint
            progressFill.style.webkitTransform = 'translateZ(0)';
            
            // Additional Safari fix: trigger a reflow
            progressFill.style.display = 'none';
            progressFill.offsetHeight; // Force reflow
            progressFill.style.display = '';
        }
        
        if (progressIndicator) {
            // Safari fix: Remove and re-add the left position
            progressIndicator.style.left = '';
            void progressIndicator.offsetLeft;
            progressIndicator.style.left = `${progressPercentage}%`;
            // Force Safari repaint
            progressIndicator.style.webkitTransform = 'translate(-50%, -50%) translateZ(0)';
        }
        
        // Check for milestone achievements and show messages
        this.checkMilestoneAchievements(current);
        
        // Update milestone states
        const milestoneElements = document.querySelectorAll('.milestone');
        let nextTarget = null;
        
        milestoneElements.forEach((elem, index) => {
            const milestoneValue = milestones[index];
            const icon = elem.querySelector('.milestone-icon');
            
            elem.classList.remove('unlocked', 'achieved', 'next-target');
            
            if (current >= milestoneValue && milestoneValue > 0) {
                elem.classList.add('achieved');
                icon.textContent = '✅';
            } else if (current >= milestoneValue && milestoneValue === 0) {
                // Special case for 0 - keep star icon when achieved
                elem.classList.add('achieved');
                // Always keep the star icon for the start milestone
                // Don't change the icon content
            } else if (!nextTarget && milestoneValue > current) {
                nextTarget = milestoneValue;
                elem.classList.add('next-target');
                if (milestoneValue !== 0) {  // Only change icon if not start milestone
                    icon.textContent = '🎯';
                }
            } else {
                if (milestoneValue !== 0) {  // Only change icon if not start milestone
                    icon.textContent = '🔒';
                }
            }
        });
        
        // Update progress message
        const progressMessage = document.getElementById('progress-message');
        if (progressMessage) {
            if (current === 0) {
                progressMessage.textContent = `Start your journey • ${unlockAt} comparisons to unlock ${prize}`;
                progressMessage.classList.remove('unlocked');
            } else if (current < unlockAt) {
                progressMessage.textContent = `Keep going! ${unlockAt - current} more to unlock ${prize}`;
                progressMessage.classList.remove('unlocked');
            } else {
                // Unlocked: the message carries a link to the results, because on a laptop the
                // button itself sits below the fold
                let lead;
                if (current < solidAt) lead = `${readyName} is ready`;
                else if (current < maxMilestone) lead = `Power ranker! ${readyName} keeps getting sharper`;
                else lead = `${current} comparisons in`;
                progressMessage.textContent = `${lead} • `;
                const link = document.createElement('button');
                link.type = 'button';
                link.className = 'progress-results-link';
                link.textContent = 'See it, then keep ranking →';
                link.addEventListener('click', () => this.openResultsFromNudge('progress_link'));
                progressMessage.appendChild(link);
                progressMessage.classList.add('unlocked');
            }
        }
    }
    
    checkMilestoneAchievements(current) {
        // Use milestone messages from KanyeMessages
        const milestoneMessages = KanyeMessages.milestones;
        
        // Check for new milestones
        for (const [milestone, message] of Object.entries(milestoneMessages)) {
            const milestoneNum = parseInt(milestone);
            if (current >= milestoneNum && !this.achievedMilestones.has(milestoneNum)) {
                this.achievedMilestones.add(milestoneNum);
                this.showMilestoneNotification(message);
            }
        }
    }
    
    // onClick makes the notification a button. It ignores taps for its first 700ms, so a tap already
    // on its way to a song card cannot land on it and pull the visitor out of the ranking.
    showMilestoneNotification(message, { onClick = null, duration = 4000, className = '' } = {}) {
        // Create notification element
        const notification = document.createElement(onClick ? 'button' : 'div');
        notification.className = `milestone-notification ${className}`.trim();
        notification.textContent = message;
        if (onClick) {
            notification.type = 'button';
            const armedAt = Date.now() + 700;
            notification.addEventListener('click', () => {
                if (Date.now() < armedAt) return;
                notification.remove();
                onClick();
            });
        }
        
        // Style the notification
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            left: 50%;
            transform: translateX(-50%);
            background: linear-gradient(135deg, #FFD93D 0%, #FF8E53 100%);
            color: #000;
            padding: 16px 24px;
            border-radius: 8px;
            font-weight: 600;
            font-size: 16px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
            z-index: 1000;
            animation: slideInDown 0.5s ease-out;
            border: none;
            font-family: inherit;
            width: max-content;
            max-width: calc(100vw - 24px);
            ${onClick ? 'cursor: pointer;' : ''}
        `;
        
        // Add animation keyframes if not already present
        if (!document.querySelector('#milestone-animations')) {
            const style = document.createElement('style');
            style.id = 'milestone-animations';
            style.textContent = `
                @keyframes slideInDown {
                    from {
                        transform: translate(-50%, -100%);
                        opacity: 0;
                    }
                    to {
                        transform: translate(-50%, 0);
                        opacity: 1;
                    }
                }
                @keyframes slideOutUp {
                    from {
                        transform: translate(-50%, 0);
                        opacity: 1;
                    }
                    to {
                        transform: translate(-50%, -100%);
                        opacity: 0;
                    }
                }
            `;
            document.head.appendChild(style);
        }
        
        // Add to document
        document.body.appendChild(notification);
        
        // Remove after 4 seconds (longer for the one that can be tapped)
        setTimeout(() => {
            notification.style.transition = 'opacity 0.4s ease-in';
            notification.style.opacity = '0';
            setTimeout(() => {
                notification.remove();
            }, 500);
        }, duration);
    }

    // The two nudges toward results (the notification at the unlock and the link in the progress
    // message) do what the button does; the event says which one worked
    openResultsFromNudge(source) {
        const button = this.elements.showResultsButton;
        if (!button || button.disabled) return;
        if (window.analytics?.trackResultsNudgeClicked) {
            const current = parseInt(document.getElementById('current-comparison')?.textContent, 10) || 0;
            window.analytics.trackResultsNudgeClicked(source, current, this.progress.key);
        }
        button.click();
    }
    
    updateShowResultsButton(currentComparisons) {
        const minComparisons = this.progress.unlockAt;
        const showResultsBtn = this.elements.showResultsButton;
        const lockIcon = showResultsBtn.querySelector('.btn-lock-icon');
        const btnText = showResultsBtn.querySelector('.btn-text');
        
        // Safari fix: Log current state for debugging
        
        if (currentComparisons < minComparisons) {
            // Keep button visible but locked
            showResultsBtn.disabled = true;
            showResultsBtn.classList.add('btn-locked');
            showResultsBtn.classList.remove('unlock-animation');
            if (lockIcon) lockIcon.style.display = 'inline-block';
            showResultsBtn.title = `Complete ${minComparisons - currentComparisons} more comparisons to unlock`;
            showResultsBtn.classList.remove('results-ready');
            if (btnText) btnText.textContent = this.progress.doneLabel;
            this.readyAnnounced.delete(this.progress.key);
        } else {
            // Unlock the button
            if (showResultsBtn.disabled) {
                // First time unlocking - add animation
                showResultsBtn.classList.add('unlock-animation');
                setTimeout(() => {
                    showResultsBtn.classList.remove('unlock-animation');
                }, 600);
            }

            // Say once per ranking that the results exist and that looking is not the end. Only at
            // the unlock itself: coming back from results or from the other mode says nothing.
            showResultsBtn.classList.add('results-ready');
            if (btnText) btnText.textContent = this.progress.readyLabel;
            if (!this.readyAnnounced.has(this.progress.key)) {
                this.readyAnnounced.add(this.progress.key);
                if (currentComparisons === minComparisons) {
                    this.showMilestoneNotification(`🏆 ${this.progress.readyName} is ready · Tap to see it`, {
                        onClick: () => this.openResultsFromNudge('unlock_toast'),
                        duration: 7000,
                        className: 'results-ready-toast'
                    });
                }
            }
            
            showResultsBtn.disabled = false;
            showResultsBtn.classList.remove('btn-locked');
            if (lockIcon) lockIcon.style.display = 'none';
            showResultsBtn.title = `Show ${this.progress.prize}`;
            
            // Safari fix: Force button state update
            if (window.safari || /^((?!chrome|android).)*safari/i.test(navigator.userAgent)) {
                showResultsBtn.style.opacity = '0.99';
                void showResultsBtn.offsetHeight;
                showResultsBtn.style.opacity = '';
            }
        }
    }
    
    // Album mode: each card shows an album (cover, name, artist, year) and a line of its biggest songs
    displayAlbumComparison(albumA, albumB, highlightsA = '', highlightsB = '') {
        [['a', albumA, highlightsA], ['b', albumB, highlightsB]].forEach(([side, album, highlights]) => {
            const card = this.elements.songCards[side];
            if (!card || !album) return;
            card.title.textContent = UI.ALBUM_SHORT_NAMES[album.id] || album.name;
            card.album.textContent = UI.albumArtist(album);
            card.year.textContent = `(${album.year})`;
            card.albumArt.onerror = function() {
                this.onerror = null;
                this.src = 'assets/album-covers/placeholder.svg';
            };
            card.albumArt.style.backgroundColor = album.id === 'v1' || album.id === 'v2' ? '#000' : '';
            card.albumArt.src = album.coverArt ? `assets/album-covers/${album.coverArt}` : 'assets/album-covers/placeholder.svg';
            card.albumArt.alt = `${album.name} album cover`;
            const label = document.getElementById(`clip-label-${side}`);
            if (label) label.textContent = highlights;
        });
    }

    // Album results page: every album in head-to-head rating order
    displayAlbumRanking(ranked, picks) {
        const list = document.getElementById('album-ranking');
        const subtitle = document.getElementById('album-results-subtitle');
        if (subtitle) subtitle.textContent = `All ${ranked.length} albums, ranked from your ${picks} head-to-head picks`;
        if (!list) return;
        list.replaceChildren(...ranked.map(({ album }, index) =>
            this.createAlbumResultItem(index + 1, { album }, `${UI.albumArtist(album)} · ${album.year}`)));
    }

    // Songs / Albums switch on both results pages; current is the mode whose results are showing
    updateModeSwitch(current, status) {
        document.querySelectorAll('.mode-tab').forEach(tab => {
            tab.setAttribute('aria-selected', String(tab.dataset.mode === current));
            const statusEl = tab.querySelector('.mode-tab-status');
            if (statusEl) statusEl.textContent = status[tab.dataset.mode] || '';
        });
    }

    // Credited artist for album cards (collabs and group albums aren't solo Kanye)
    static albumArtist(album) {
        return UI.ALBUM_ARTISTS[album?.id] || 'Kanye West';
    }

    displayComparison(songA, songB, albumsMap) {
        
        try {
            const albumA = albumsMap.get(songA.albumId);
            const albumB = albumsMap.get(songB.albumId);
            
            
            // Ensure the comparison screen is visible
            if (!this.screens.comparison.classList.contains('active')) {
            }
            
            try {
                this.updateSongCard('a', songA, albumA);
            } catch (error) {
            }
            
            try {
                this.updateSongCard('b', songB, albumB);
            } catch (error) {
            }
            
        } catch (error) {
            this.showError('Failed to display songs. Please refresh and try again.');
        }
    }
    
    updateSongCard(side, song, album) {
        try {
            const card = this.elements.songCards[side];
            
            if (!card || !song) {
                throw new Error(`Invalid card or song data for side ${side}`);
            }
            
            // Validate required card elements
            const cardElements = {
                title: card.title,
                album: card.album,
                year: card.year,
                albumArt: card.albumArt
            };
            
            const validation = KanyeUtils.validateElements(cardElements);
            if (!validation.isValid) {
                throw new Error(`Missing card elements for ${side}: ${validation.missing.join(', ')}`);
            }
        
        // Censor specific titles for display
        const displayTitle = KanyeUtils.getCensoredTitle(song.title);
        card.title.textContent = displayTitle || 'Unknown Title';
        
        // Display "Vultures" instead of "Vultures 1" for better UX
        const displayAlbumName = album?.name === 'Vultures 1' ? 'Vultures' : (album ? album.name : 'Unknown Album');
        card.album.textContent = displayAlbumName;
        
        card.year.textContent = album ? `(${album.year})` : '';
        
        // Reset image handlers
        card.albumArt.onerror = null;
        
        let albumArtPath = 'assets/album-covers/placeholder.svg';
        if (album && album.coverArt) {
            albumArtPath = `assets/album-covers/${album.coverArt}`;
        }
        
        
        // Set up error handler first
        card.albumArt.onerror = function() {
            this.onerror = null; // Prevent infinite loop
            this.src = 'assets/album-covers/placeholder.svg';
            this.style.backgroundColor = '#f0f0f0';
        };
        
        // Add onload handler to confirm successful loads
        card.albumArt.onload = function() {
        };
        
        // Special handling for Vultures albums - set background first
        if (album && (album.name === 'Vultures 1' || album.name === 'Vultures 2')) {
            card.albumArt.style.backgroundColor = '#000';
        }
        
        // Then set the source
        card.albumArt.src = albumArtPath;
        card.albumArt.alt = album ? `${album.name} album cover` : 'Album cover';
        
        // Determine artist name based on album
        let artistName = 'Kanye West';
        if (album) {
            if (album.name === 'Vultures 1' || album.name === 'Vultures 2') {
                artistName = '¥$';
            } else if (album.name === 'Kids See Ghosts') {
                artistName = 'Kids See Ghosts';
            }
        }
        
        // Set YouTube URL
        if (card.youtubeLink) {
            const youtubeQuery = encodeURIComponent(`${song.title} ${artistName}`);
            card.youtubeLink.href = `https://www.youtube.com/results?search_query=${youtubeQuery}`;
        } else {
        }
        

        if (card.previewBtn) {
            // Always apply album-specific colors first
            if (window.getAlbumColors) {
                const albumColors = window.getAlbumColors(song.albumId);
                card.previewBtn.style.setProperty('background-color', albumColors.primary, 'important');
                card.previewBtn.style.setProperty('color', albumColors.text, 'important');
                card.previewBtn.style.setProperty('border-color', albumColors.primary, 'important');
                card.previewBtn.style.setProperty('border', `2px solid ${albumColors.primary}`, 'important');
                
                // Add hover effect with inline style
                card.previewBtn.onmouseenter = function() {
                    this.style.setProperty('background-color', albumColors.secondary, 'important');
                    this.style.setProperty('border-color', albumColors.secondary, 'important');
                };
                card.previewBtn.onmouseleave = function() {
                    this.style.setProperty('background-color', albumColors.primary, 'important');
                    this.style.setProperty('border-color', albumColors.primary, 'important');
                };
            }
            
            
            // Check if we have a YouTube video entry for this song
            let entry = null;
            if (window.videoLinks && window.videoLinks.videoIds) {
                const raw = KanyeUtils.getCaseInsensitiveValue(window.videoLinks.videoIds, song.title);
                entry = KanyeUtils.resolveVideoEntry(raw);
            }
            const videoId = entry ? entry.id : null;

            // Update the per-card clip-label caption (e.g., "Live at Coachella '11")
            const cardSuffix = card.previewBtn.id.slice(-1);
            const clipLabelEl = document.getElementById(`clip-label-${cardSuffix}`);
            if (clipLabelEl) {
                clipLabelEl.textContent = entry && entry.label ? entry.label : '';
            }

            if (videoId) {
                card.previewBtn.dataset.videoId = videoId;
                card.previewBtn.classList.remove('disabled');
                card.previewBtn.classList.add('has-preview');  // Add this class for YouTube preview fallback
                card.previewBtn.textContent = '▶ Watch';
            } else {
                delete card.previewBtn.dataset.videoId;
                card.previewBtn.classList.add('disabled');
                card.previewBtn.classList.remove('has-preview');  // Remove this class
                card.previewBtn.textContent = 'Unavailable';
            }
        } else {
        }
        
        if (card.chooseBtn) {
            card.chooseBtn.dataset.songId = song.id;
        } else {
        }
        
        if (card.container) {
            card.container.classList.remove('fade-in');
            void card.container.offsetWidth;
            card.container.classList.add('fade-in');
        } else {
        }
        
        // Attach YouTube preview hover listeners
        if (this.youtubePreview) {
            this.youtubePreview.attachHoverListeners(card.container, song.title, album ? album.name : '');
        }
        
        // Force YouTube preview system to update
        if (window.youtubePreviewFallback && typeof window.youtubePreviewFallback.markPreviewableSongs === 'function') {
            setTimeout(() => {
                window.youtubePreviewFallback.markPreviewableSongs();
            }, 50);
        }
        
        } catch (error) {
            console.error(`Failed to update song card ${side}:`, error);
            // Show minimal card with error state
            if (card && card.container) {
                card.container.classList.add('error-state');
            }
        }
    }
    
    displayResults(topSongs, topAlbums, albumsMap) {
        try {
            // Validate inputs
            if (!Array.isArray(topSongs) || !Array.isArray(topAlbums) || !albumsMap) {
                throw new Error('Invalid data for displaying results');
            }
            
            // Validate elements exist
            if (!this.elements.topSongs || !this.elements.topAlbums) {
                throw new Error('Result containers not found');
            }
            
            this.elements.topSongs.innerHTML = '';
            this.elements.topAlbums.innerHTML = '';
            this.displayedTopSongs = topSongs;

            topSongs.forEach((song, index) => {
                try {
                    const album = albumsMap.get(song.albumId);
                    const resultItem = this.createResultItem(index + 1, song, album, true);
                    this.elements.topSongs.appendChild(resultItem);
                } catch (error) {
                    console.error(`Failed to create result item for song ${index + 1}:`, error);
                }
            });
            
            topAlbums.forEach((album, index) => {
                try {
                    const resultItem = this.createAlbumResultItem(index + 1, album);
                    this.elements.topAlbums.appendChild(resultItem);
                } catch (error) {
                    console.error(`Failed to create album result item ${index + 1}:`, error);
                }
            });
            
        } catch (error) {
            KanyeUtils.handleError(error, 'results-display');
        }
    }
    
    createResultItem(rank, song, album, showRating = true) {
        const div = document.createElement('div');
        div.className = 'result-item';
        
        const albumArtPath = album && album.coverArt 
            ? `assets/album-covers/${album.coverArt}` 
            : 'assets/album-covers/placeholder.svg';
        
        // Get video entry for preview - videos are keyed by song title
        const rawEntry = window.videoLinks && window.videoLinks.videoIds
            ? window.videoLinks.videoIds[song.title]
            : null;
        const entry = KanyeUtils.resolveVideoEntry(rawEntry);
        const videoId = entry ? entry.id : null;

        // Censor specific titles for display
        const displayTitle = KanyeUtils.getCensoredTitle(song.title);
        const spotifyUrl = KanyeUtils.spotifyTrackUrl(song.spotifyUri);

        div.innerHTML = `
            <div class="result-rank">#${rank}</div>
            <img class="result-album-art" src="${albumArtPath}" alt="${album ? album.name : 'Album'} album cover" onerror="this.onerror=null; this.src='assets/album-covers/placeholder.svg';">
            <div class="result-info">
                <div class="result-title">${displayTitle}</div>
                <div class="result-album">${album ? album.name : ''}</div>
            </div>
            <div class="result-actions">
                <button class="btn-small preview-btn ${videoId ? 'has-preview' : ''}"
                        data-video-id="${videoId || ''}"
                        data-album-id="${song.albumId || ''}"
                        ${!videoId ? 'disabled' : ''}>
                    ▶ Watch
                </button>
                ${spotifyUrl ? `
                <a class="btn-small spotify-btn" href="${spotifyUrl}" target="_blank" rel="noopener"
                   aria-label="Open ${displayTitle} in Spotify">
                    <svg class="spotify-glyph" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.42 1.56-.299.421-1.02.599-1.559.3z"/></svg>
                    Spotify
                </a>` : ''}
            </div>
        `;

        const spotifyBtn = div.querySelector('.spotify-btn');
        if (spotifyBtn) {
            spotifyBtn.addEventListener('click', () => {
                KanyeUtils.trackAnalytics('trackExternalLinkClick', 'spotify', song.title, album ? album.name : '');
            });
        }

        // Apply album-specific colors to preview button
        const previewBtn = div.querySelector('.preview-btn');
        if (previewBtn && !previewBtn.disabled && window.getAlbumColors) {
            const albumColors = window.getAlbumColors(song.albumId);
            previewBtn.style.setProperty('background-color', albumColors.primary, 'important');
            previewBtn.style.setProperty('color', albumColors.text, 'important');
            previewBtn.style.setProperty('border-color', albumColors.primary, 'important');
            previewBtn.style.setProperty('border', `2px solid ${albumColors.primary}`, 'important');
            
            // Add hover effect with inline style
            previewBtn.onmouseenter = function() {
                this.style.setProperty('background-color', albumColors.secondary, 'important');
                this.style.setProperty('border-color', albumColors.secondary, 'important');
                this.style.setProperty('transform', 'translateY(-1px)', 'important');
                this.style.setProperty('box-shadow', `0 4px 12px ${albumColors.secondary}40`, 'important');
            };
            previewBtn.onmouseleave = function() {
                this.style.setProperty('background-color', albumColors.primary, 'important');
                this.style.setProperty('border-color', albumColors.primary, 'important');
                this.style.setProperty('transform', 'none', 'important');
                this.style.setProperty('box-shadow', 'none', 'important');
            };
        }
        
        // The preview system uses a global click handler that looks for .preview-btn
        // and gets the song title from the result item, so we don't need a custom handler
        // Just ensure the song title is accessible
        const titleElement = div.querySelector('.result-title');
        if (titleElement) {
            titleElement.classList.add('song-title'); // Add class for preview system
        }
        
        return div;
    }
    
    // Copies the displayed Top 10 as plain text; falls back to execCommand where the Clipboard API is blocked
    async copyTracklist() {
        const songs = this.displayedTopSongs || [];
        if (songs.length === 0) return false;
        const text = KanyeUtils.formatTracklist(songs);

        let copied = false;
        try {
            await navigator.clipboard.writeText(text);
            copied = true;
        } catch (error) {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.setAttribute('readonly', '');
            textarea.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
            document.body.appendChild(textarea);
            textarea.select();
            try {
                copied = document.execCommand('copy');
            } catch (fallbackError) {
                copied = false;
            }
            textarea.remove();
        }

        if (copied) {
            this.showSuccess(`Copied your Top ${songs.length}. Paste it into TuneMyMusic to make a playlist.`);
            KanyeUtils.trackAnalytics('trackTracklistCopied', songs.length);
        } else {
            this.showError("Couldn't copy the tracklist. Try again from a different browser.");
        }
        return copied;
    }

    createAlbumResultItem(rank, albumData, subtitle = albumData.album.year) {
        const div = document.createElement('div');
        div.className = 'result-item';
        
        const albumArtPath = albumData.album.coverArt 
            ? `assets/album-covers/${albumData.album.coverArt}` 
            : 'assets/album-covers/placeholder.jpg';
        
        div.innerHTML = `
            <div class="result-rank">#${rank}</div>
            <img class="result-album-art" src="${albumArtPath}" alt="${albumData.album.name} album cover">
            <div class="result-info">
                <div class="result-title">${albumData.album.name}</div>
                <div class="result-album">${subtitle}</div>
            </div>
        `;
        
        return div;
    }
    
    showOverlay(message = 'Loading...') {
        // Overlay disabled for now
    }
    
    hideOverlay() {
        // Overlay disabled for now
    }
    
    showError(message) {
        const errorDiv = document.createElement('div');
        errorDiv.className = 'error-message';
        errorDiv.textContent = message;
        errorDiv.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #ff4444;
            color: white;
            padding: 1rem 2rem;
            border-radius: 8px;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
            z-index: 1000;
            animation: slideInRight 0.3s ease-out;
        `;
        
        document.body.appendChild(errorDiv);
        
        setTimeout(() => {
            errorDiv.style.animation = 'slideOutRight 0.3s ease-out';
            setTimeout(() => errorDiv.remove(), 300);
        }, 3000);
    }
    
    showSuccess(message) {
        const successDiv = document.createElement('div');
        successDiv.className = 'success-message';
        successDiv.textContent = message;
        successDiv.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #44ff44;
            color: #333;
            padding: 1rem 2rem;
            border-radius: 8px;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
            z-index: 1000;
            animation: slideInRight 0.3s ease-out;
        `;
        
        document.body.appendChild(successDiv);
        
        setTimeout(() => {
            successDiv.style.animation = 'slideOutRight 0.3s ease-out';
            setTimeout(() => successDiv.remove(), 300);
        }, 3000);
    }
    
    showWarning(message) {
        const warningDiv = document.createElement('div');
        warningDiv.className = 'warning-message';
        warningDiv.textContent = message;
        warningDiv.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #FFA500;
            color: #333;
            padding: 1rem 2rem;
            border-radius: 8px;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
            z-index: 1000;
            animation: slideInRight 0.3s ease-out;
        `;
        
        document.body.appendChild(warningDiv);
        
        setTimeout(() => {
            warningDiv.style.animation = 'slideOutRight 0.3s ease-out';
            setTimeout(() => warningDiv.remove(), 300);
        }, 3000);
    }
    
    disableComparisonButtons() {
        this.elements.songCards.a.chooseBtn.disabled = true;
        this.elements.songCards.b.chooseBtn.disabled = true;
        this.elements.skipButton.disabled = true;
    }
    
    enableComparisonButtons() {
        this.elements.songCards.a.chooseBtn.disabled = false;
        this.elements.songCards.b.chooseBtn.disabled = false;
        this.elements.skipButton.disabled = false;
    }
}

UI.PROGRESS_MODES = {
    // doneLabel is the locked button. Once results unlock it reads readyLabel instead: "I'm Done" made
    // results sound like quitting, and 4 of 10 visitors who passed the unlock never opened them (Dec 2026)
    songs: { key: 'songs', unlockAt: KanyeUtils.RESULTS_UNLOCK_AT, milestones: [0, KanyeUtils.RESULTS_UNLOCK_AT, 50, 100], prize: 'your results', doneLabel: "I'm Done - Show Results", readyLabel: 'See my Top 10', readyName: 'Your Top 10' },
    albums: { key: 'albums', unlockAt: KanyeUtils.ALBUM_TIER_UNLOCK_AT, milestones: [0, KanyeUtils.ALBUM_TIER_UNLOCK_AT, 30, 50], prize: 'your album ranking', doneLabel: "I'm Done - Show Results", readyLabel: 'See my album ranking', readyName: 'Your album ranking' }
};

// Card titles that would otherwise wrap to a second line
UI.ALBUM_SHORT_NAMES = {
    mbdtf: 'MBDTF'
};

UI.ALBUM_ARTISTS = {
    wtt: 'Kanye West & Jay-Z',
    cruel: 'Kanye West & G.O.O.D. Music',
    ksg: 'Kids See Ghosts (Kanye & Kid Cudi)',
    v1: '¥$ (Ye & Ty Dolla $ign)',
    v2: '¥$ (Ye & Ty Dolla $ign)'
};

// Make class available globally
window.UI = UI;