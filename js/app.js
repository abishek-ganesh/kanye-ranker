/**
 * Kanye Ranker - An ELO-based song ranking application
 * Created by Abishek Ganesh
 * 
 * Main application logic
 */
class KanyeRankerApp {
    // ==============================
    // CONSTRUCTOR & INITIALIZATION
    // ==============================
    constructor() {
        
        try {
            this.ui = new UI();
        } catch (error) {
            console.error('Failed to initialize UI:', error);
            alert('Failed to initialize app interface. Please refresh the page.');
            throw error;
        }
        
        try {
            this.elo = new EloRating(32);
        } catch (error) {
            console.error('Failed to initialize ELO system:', error);
            this.ui?.showError('Failed to initialize ranking system. Please refresh the page.');
            throw error;
        }
        
        // ShareManager removed - using share-simple.js instead
        
        this.songs = [];
        this.albums = new Map();
        this.songRatings = new Map();
        this.pairings = [];
        this.currentPairIndex = 0;
        this.sessionStartTime = Date.now();
        this.minComparisons = 50;
        this.isProcessingChoice = false;
        this.backButton = null;
        
        // Exploration/Exploitation tracking
        this.userFavorites = new Set(); // Track songs user has chosen as winners
        
        // Dynamic pairing properties
        this.lastWinnerId = null; // Track the last winner for carry-over
        this.lastWinnerPosition = null; // Track which position (a/b) the winner was in
        this.consecutiveWins = 0; // Track consecutive wins by the same song
        this.carryOverProbability = 0.75; // 75% chance to carry over winner
        this.comparisonsSinceBreak = 0; // Track comparisons for fatigue prevention

        // Album coverage: every album gets a compared song by comparison 20 and a second by 30,
        // so the albums ranking and tier list aren't limited to the most-streamed albums
        this.albumCoverage = { firstBy: 20, secondBy: 30, slack: 3, maxSkippedSongs: 2 };

        this.songRequests = typeof SongRequestQueue !== 'undefined' ? new SongRequestQueue() : null;
        this.tierList = typeof TierListCore !== 'undefined' ? new TierListCore() : null;

        // 'songs' (default) or 'albums' (albums head to head). Both sessions can exist side by side;
        // modeState keeps the inactive mode's pick counter and undo history until Start Over
        this.mode = 'songs';
        this.modeState = {};
        this.albumRanker = null;
        this.albumTierList = null;
        this.albumHighlights = new Map();

        this.init();
    }
    
    // ==============================
    // INITIALIZATION & SETUP
    // ==============================
    async init() {
        try {
            
            if (window.analytics) {
                window.analytics.trackScreenView('landing', {
                    referrer: document.referrer
                });
            }
            
            await this.loadData();
            
            this.attachEventListeners();
            
            // Initialize share system
            
            // Initialize back button
            this.backButton = new BackButtonManager(this);

            // kanyeranker.com/?mode=albums starts album mode straight away; START on the /albums page adds from=albums-page
            const params = new URLSearchParams(window.location.search);
            if (params.get('mode') === 'albums') {
                this.startAlbumRanking(params.get('from') === 'albums-page' ? 'albums_page' : 'link');
            }
            
            // Share functionality removed per user request
            // if (this.share) {
            //     const sharedSongIds = this.share.parseShareUrl();
            //     if (sharedSongIds) {
            //         await this.share.displaySharedResults(sharedSongIds);
            //         return;
            //     }
            // }
            
            // Session saving removed - users start fresh each time
            
        } catch (error) {
            KanyeUtils.handleError(error, 'initialization');
            if (window.analytics) {
                window.analytics.trackError(error.message, 'app_init');
            }
            throw error;
        }
    }
    
    // ==============================
    // DATA LOADING & VALIDATION
    // ==============================
    async loadData() {
        try {
            // Ensure KanyeMessages is loaded and has the method
            const loadingMessage = (window.KanyeMessages && typeof window.KanyeMessages.getRandomMessage === 'function') ? 
                window.KanyeMessages.getRandomMessage('loading') : 
                'Loading song database...';
            this.ui.showOverlay(loadingMessage);
            const response = await fetch('data/songs.json?v=4');
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const data = await response.json();
            
            // Validate data structure
            if (!data || typeof data !== 'object') {
                throw new Error('Invalid data format received');
            }
            
            if (!Array.isArray(data.songs) || data.songs.length === 0) {
                throw new Error('No songs found in data');
            }
            
            if (!Array.isArray(data.albums) || data.albums.length === 0) {
                throw new Error('No albums found in data');
            }
            
            this.songs = data.songs;
            
            // Safely load albums with validation
            data.albums.forEach(album => {
                if (album && album.id) {
                    this.albums.set(album.id, album);
                }
            });
            
            // Initialize ratings with validation
            this.songs.forEach(song => {
                if (song && song.id) {
                    this.songRatings.set(song.id, song.initialRating || 1500);
                }
            });
            
            this.ui.hideOverlay();
            
        } catch (error) {
            this.ui.hideOverlay();
            KanyeUtils.handleError(error, 'data-loading');
            
            // Initialize empty arrays to prevent cascading errors
            this.songs = [];
            this.albums = new Map();
            this.songRatings = new Map();
            
            // Disable start button if data load fails
            if (this.ui.elements.startButton) {
                this.ui.elements.startButton.disabled = true;
                this.ui.elements.startButton.textContent = 'Data Load Failed';
            }
        }
    }
    
    // ==============================
    // EVENT HANDLING & UI SETUP
    // ==============================
    attachEventListeners() {
        
        // Core buttons
        if (this.ui.elements.startButton) {
            this.ui.elements.startButton.addEventListener('click', () => {
                this.startRanking();
            });
        }

        document.getElementById('start-album-mode')?.addEventListener('click', () => this.startAlbumRanking('button'));
        document.getElementById('album-keep-ranking')?.addEventListener('click', () => this.startAlbumRanking('results'));
        document.getElementById('album-restart')?.addEventListener('click', () => this.restart());
        document.getElementById('open-album-tier-list')?.addEventListener('click', () => window.tierListUI?.open({ albumsOnly: true }));
        // Songs / Albums switch on both results pages
        document.querySelectorAll('.mode-tab').forEach(tab => tab.addEventListener('click', () => {
            if (tab.getAttribute('aria-selected') === 'true') return;
            if (tab.dataset.mode === 'albums') this.openAlbumMode();
            else this.openSongMode();
        }));
        
        if (this.ui.elements.skipButton) {
            this.ui.elements.skipButton.addEventListener('click', () => {
                this.skipComparison();
            });
        }
        
        if (this.ui.elements.showResultsButton) {
            this.ui.elements.showResultsButton.addEventListener('click', () => {
                this.showResults('early_exit');
            });
        }
        
        if (this.ui.elements.restartButton) {
            this.ui.elements.restartButton.addEventListener('click', () => {
                this.restart();
            });
        }
        
        // Continue ranking button
        const continueRankingBtn = document.getElementById('continue-ranking');
        if (continueRankingBtn) {
            continueRankingBtn.addEventListener('click', () => {
                this.continueRanking();
            });
        }
        
        // Export buttons
        if (this.ui.elements.exportSongsImageButton) {
            this.ui.elements.exportSongsImageButton.addEventListener('click', () => {
                this.exportSongsImage();
            });
        }
        
        if (this.ui.elements.exportAlbumsImageButton) {
            this.ui.elements.exportAlbumsImageButton.addEventListener('click', () => {
                this.exportAlbumsImage();
            });
        }

        const copyTracklistBtn = document.getElementById('copy-tracklist');
        if (copyTracklistBtn) {
            copyTracklistBtn.addEventListener('click', () => this.ui.copyTracklist());
        }

        // Song choice buttons
        if (this.ui.elements.songCards.a.chooseBtn) {
            this.ui.elements.songCards.a.chooseBtn.addEventListener('click', () => {
                this.chooseSong('a');
            });
        } else {
            console.error('Choose A button not found!');
        }
        
        if (this.ui.elements.songCards.b.chooseBtn) {
            this.ui.elements.songCards.b.chooseBtn.addEventListener('click', () => {
                this.chooseSong('b');
            });
        } else {
            console.error('Choose B button not found!');
        }
        
        // Make entire song cards clickable
        if (this.ui.elements.songCards.a.container) {
            this.ui.elements.songCards.a.container.style.cursor = 'pointer';
            this.ui.elements.songCards.a.container.addEventListener('click', (e) => {
                // Don't trigger if clicking on links or preview button
                if (e.target.tagName === 'A' || e.target.classList.contains('preview-btn')) {
                    return;
                }
                this.chooseSong('a');
            });
        }
        
        if (this.ui.elements.songCards.b.container) {
            this.ui.elements.songCards.b.container.style.cursor = 'pointer';
            this.ui.elements.songCards.b.container.addEventListener('click', (e) => {
                // Don't trigger if clicking on links or preview button
                if (e.target.tagName === 'A' || e.target.classList.contains('preview-btn')) {
                    return;
                }
                this.chooseSong('b');
            });
        }
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this.handleKeyPress(e));
        
        // Add external link tracking
        document.addEventListener('click', (e) => {
            // Track YouTube link clicks
            if (e.target.id && (e.target.id === 'youtube-a' || e.target.id === 'youtube-b')) {
                const songCard = e.target.closest('.song-card');
                const songTitle = songCard?.querySelector('.song-title')?.textContent || '';
                const albumName = songCard?.querySelector('.album-name')?.textContent || '';
                
                if (window.analytics) {
                    window.analytics.trackExternalLinkClick('youtube', songTitle, albumName);
                }
            }
            

        });
        
    }
    
    
    startRanking() {
        try {
            this.setMode('songs');
            if (window.analytics) {
                window.analytics.trackScreenView('comparison');
                window.analytics.trackRankingStarted();
            }
            
            // Validate songs are loaded
            if (!this.songs || this.songs.length === 0) {
                throw new Error('No songs available for ranking');
            }
            
            // Clear any previous comparison history for a fresh start
            this.elo = new EloRating(32);
            this.currentPairIndex = 0;
            this.songRequests?.clear();
            this.backButton?.clear();

            // Clear any cached data that might have old paths
            try {
                localStorage.removeItem('albumCache');
                localStorage.removeItem('songsCache');
                // Clear ALL localStorage to eliminate any cached old album paths
                Object.keys(localStorage).forEach(key => {
                    if (key.includes('album') || key.includes('vultures') || key.includes('cover')) {
                        localStorage.removeItem(key);
                    }
                });
            } catch (storageError) {
                // LocalStorage might be disabled or full
                console.warn('Could not clear localStorage:', storageError);
            }
            
            this.generatePairings();
            if (!this.pairings || this.pairings.length === 0) {
                throw new Error('Failed to generate song pairings');
            }
            
            // Add delay to ensure DOM is ready
            setTimeout(() => {
                this.ui.showScreen('comparison');
                // Initialize the completed comparisons display to 0
                if (this.ui.elements.completedComparisons) {
                    this.ui.elements.completedComparisons.textContent = '0';
                }
                // Initialize the milestone progress at 0
                this.ui.updateProgressBar(0, 0, 0);
                setTimeout(() => {
                    // Ensure album colors are loaded
                    if (!window.getAlbumColors && window.AlbumColors) {
                        window.getAlbumColors = window.AlbumColors.getColors;
                    }
                    this.showNextComparison();
                }, 200);
            }, 100);
            
        } catch (error) {
            KanyeUtils.handleError(error, 'initialization');
        }
    }
    
    // ==============================
    // SONG TIER SYSTEM & PAIRING
    // ==============================
    initializeSongTiers() {
        const songIds = Array.from(this.songRatings.keys());
        
        // Define Kanye's most popular albums that should appear more often
        // Added 'grad' (Graduation) and 'cruel' (Cruel Summer) to the list per user request
        const popularAlbumIds = ['cd', 'lr', 'grad', '808s', 'mbdtf', 'wtt', 'cruel', 'yeezus', 'tlop'];
        
        // Sort ALL songs by spotifyStreams to get ACTUAL popularity ranking
        const songsWithStreams = this.songs
            .filter(song => songIds.includes(song.id))
            .map(song => ({
                id: song.id,
                title: song.title,
                albumId: song.albumId,
                spotifyStreams: song.spotifyStreams || 0,
                spotifyRank: song.spotifyRank || 999,
                isFromPopularAlbum: popularAlbumIds.includes(song.albumId),
                song: song
            }))
            .sort((a, b) => {
                // Sort by actual Spotify streams (higher is better)
                return b.spotifyStreams - a.spotifyStreams;
            });
        
        // Create different tiers of songs by ACTUAL stream count
        const top20Songs = songsWithStreams.slice(0, 20);
        const top50Songs = songsWithStreams.slice(0, 50);
        const top100Songs = songsWithStreams.slice(0, 100);
        
        // Skits, interludes, freestyles and other non-song tracks stay out of the early boost pools
        const excludedSongs = new Set([
            'Frank\'s Track', 'Skit #1', 'Skit #2', 'Skit #3', 'Skit #4',
            'Intro', 'Outro', 'Interlude', 'I Love Kanye', 'Low Lights',
            'Pt. 2', 'Silver Surfer Intermission', 'Facts (Charlie Heat Version)',
            'Freestyle 4', '30 Hours', 'Feedback', 'Highlights'
        ]);
        const isEarlyPoolSong = s => {
            const title = s.title.toLowerCase();
            return !excludedSongs.has(s.title) && !['skit', 'interlude', 'freestyle'].some(w => title.includes(w));
        };

        // Also create a special tier for moderately popular songs from classic albums
        const classicAlbumSongs = songsWithStreams
            .filter(s => s.isFromPopularAlbum && s.spotifyStreams > 10000000 && isEarlyPoolSong(s))
            .slice(0, 80); // Top 80 songs from classic albums
        
        // Create Sets for O(1) lookup to strictly enforce tier boundaries
        this.top20SongIds = new Set(top20Songs.map(s => s.id));
        this.top50SongIds = new Set(top50Songs.map(s => s.id));
        this.top100SongIds = new Set(top100Songs.map(s => s.id));
        this.classicAlbumSongIds = new Set(classicAlbumSongs.map(s => s.id));
        
        // Also keep arrays for random selection
        this.top20Array = Array.from(this.top20SongIds);
        this.top50Array = Array.from(this.top50SongIds);
        this.top100Array = Array.from(this.top100SongIds);
        this.classicAlbumArray = Array.from(this.classicAlbumSongIds);
        this.allSongsArray = songIds;
        
        
        // Track shown songs
        this.shownSongs = new Set();
        
        // Each album's songs, most-streamed first, minus excluded tracks (album coverage draws from these)
        this.albumCoverageSongs = new Map();
        songsWithStreams.filter(isEarlyPoolSong).forEach(s => {
            if (!this.albumCoverageSongs.has(s.albumId)) this.albumCoverageSongs.set(s.albumId, []);
            this.albumCoverageSongs.get(s.albumId).push(s.id);
        });
    }
    
    getCurrentPhase() {
        const completedComparisons = this.elo.getCompletedComparisons();
        // Phase 1: First 15 comparisons - strictly top 20 most popular songs
        if (completedComparisons < 15) return { phase: 1, pool: this.top20Array, poolName: 'top20' };
        // Phase 2: Next 15 comparisons - expand to top 50
        if (completedComparisons < 30) return { phase: 2, pool: this.top50Array, poolName: 'top50' };
        // Phase 3: Next 20 comparisons - top 100 
        if (completedComparisons < 50) return { phase: 3, pool: this.top100Array, poolName: 'top100' };
        // Phase 4: General pool
        if (completedComparisons < 80) return { phase: 4, pool: this.allSongsArray, poolName: 'all' };
        // Phase 5: Finals mode for refining top rankings
        return { phase: 5, pool: this.allSongsArray, poolName: 'finals' };
    }
    
    shouldCarryOverWinner() {
        // Check fatigue prevention rules
        if (this.consecutiveWins >= 3) {
            return false;
        }
        
        if (this.comparisonsSinceBreak >= 7) {
            return false;
        }
        
        // Otherwise use probability
        return Math.random() < this.carryOverProbability;
    }
    
    selectOpponentForWinner(winnerId, candidatePool) {
        const winnerRating = this.songRatings.get(winnerId);
        const candidates = candidatePool.filter(id => 
            id !== winnerId && 
            !this.elo.hasBeenCompared(winnerId, id) &&
            !this.elo.shouldSkipPairing(winnerId, id)
        );
        
        if (candidates.length === 0) {
            return null;
        }
        
        // Sort candidates by rating difference (prefer similar ratings)
        const candidatesWithScores = candidates.map(id => {
            const rating = this.songRatings.get(id);
            const ratingDiff = Math.abs(winnerRating - rating);
            const comparisonCount = this.elo.getComparisonCount(id);
            
            // Prefer songs with similar ratings and fewer comparisons
            const score = 1000 - ratingDiff - comparisonCount * 20;
            
            return { id, score, ratingDiff };
        }).sort((a, b) => b.score - a.score);
        
        // Select from top candidates with some randomness
        const topCandidates = candidatesWithScores.slice(0, 5);
        const selected = topCandidates[Math.floor(Math.random() * topCandidates.length)];
        
        return selected.id;
    }
    
    selectNewPair(candidatePool) {
        const poolSize = candidatePool.length;
        let attempts = 0;
        const maxAttempts = 100;
        
        // Define albums to deprioritize
        const deprioritizedAlbums = ['v1', 'donda', 'donda2', 'v2'];
        
        // Create a weighted pool that deprioritizes newer albums
        const weightedPool = candidatePool.map(songId => {
            const song = this.songs.find(s => s.id === songId);
            const isDeprioritized = song && deprioritizedAlbums.includes(song.albumId);
            // Give deprioritized albums only 20% weight
            return { songId, weight: isDeprioritized ? 0.2 : 1.0 };
        });
        
        // Helper function to select from weighted pool
        const selectWeighted = () => {
            const totalWeight = weightedPool.reduce((sum, item) => sum + item.weight, 0);
            let random = Math.random() * totalWeight;
            
            for (const item of weightedPool) {
                random -= item.weight;
                if (random <= 0) {
                    return item.songId;
                }
            }
            return weightedPool[weightedPool.length - 1].songId;
        };
        
        while (attempts < maxAttempts) {
            const songIdA = selectWeighted();
            let songIdB = selectWeighted();
            
            while (songIdB === songIdA) {
                songIdB = selectWeighted();
            }
            
            if (!this.elo.hasBeenCompared(songIdA, songIdB) && 
                !this.elo.shouldSkipPairing(songIdA, songIdB)) {
                
                // Track shown songs
                this.shownSongs.add(songIdA);
                this.shownSongs.add(songIdB);
                
                return [songIdA, songIdB];
            }
            
            attempts++;
        }
        
        return null;
    }
    
    shouldDoCrossTierChallenge() {
        const completedComparisons = this.elo.getCompletedComparisons();
        
        // Cross-tier challenges every 10 comparisons after the first 20
        if (completedComparisons >= 20 && completedComparisons % 10 === 0) {
            return true;
        }
        return false;
    }
    
    generateCrossTierChallenge() {
        // Get current top 10 songs with confidence scores
        const rankedSongs = this.songs
            .map(song => ({
                id: song.id,
                rating: this.songRatings.get(song.id),
                comparisonCount: this.elo.getComparisonCount(song.id),
                confidence: this.elo.getRatingConfidence(song.id),
                avgOpponentRating: this.elo.getAverageOpponentRating(song.id, this.songRatings)
            }))
            .sort((a, b) => b.rating - a.rating);
        
        const top10 = rankedSongs.slice(0, 10);
        const nextTier = rankedSongs.slice(10, 30); // Songs ranked 11-30
        const lowerTier = rankedSongs.slice(30, 60); // Songs ranked 31-60
        
        // Pick a top 10 song with lowest confidence or weakest schedule
        const lowConfidenceTop10 = top10
            .map(song => ({
                ...song,
                // Prioritize songs with low confidence OR weak strength of schedule
                priority: (1 - song.confidence) + (1500 - song.avgOpponentRating) / 500
            }))
            .sort((a, b) => b.priority - a.priority)
            .slice(0, 3); // Get 3 highest priority for testing
        
        if (lowConfidenceTop10.length === 0) return null;
        
        const topSong = lowConfidenceTop10[Math.floor(Math.random() * lowConfidenceTop10.length)];
        
        // Pick challenger from next tier (60%) or lower tier (40%)
        let challenger;
        if (Math.random() < 0.6 && nextTier.length > 0) {
            // Challenger from ranks 11-30 - prefer higher rated ones
            const challengers = nextTier
                .filter(song => !this.elo.hasBeenCompared(topSong.id, song.id))
                .slice(0, 10); // Top 10 from this tier
            
            if (challengers.length > 0) {
                challenger = challengers[Math.floor(Math.random() * Math.min(5, challengers.length))];
            }
        }
        
        if (!challenger && lowerTier.length > 0) {
            // Challenger from ranks 31-60 - pick exceptionally high confidence ones
            const strongChallengers = lowerTier
                .filter(song => 
                    !this.elo.hasBeenCompared(topSong.id, song.id) &&
                    song.confidence > 0.7 // Only very confident lower-tier songs
                )
                .slice(0, 5);
            
            if (strongChallengers.length > 0) {
                challenger = strongChallengers[Math.floor(Math.random() * strongChallengers.length)];
            } else {
                // Fallback to any challenger
                const anyChallengers = lowerTier.filter(song => 
                    !this.elo.hasBeenCompared(topSong.id, song.id)
                );
                if (anyChallengers.length > 0) {
                    challenger = anyChallengers[Math.floor(Math.random() * Math.min(10, anyChallengers.length))];
                }
            }
        }
        
        if (challenger) {
            return [topSong.id, challenger.id];
        }
        
        return null;
    }
    
    generateFinalsPairing() {
        // In finals mode, focus on the top 20 songs
        const rankedSongs = this.songs
            .map(song => ({
                id: song.id,
                rating: this.songRatings.get(song.id),
                comparisonCount: this.elo.getComparisonCount(song.id),
                winRate: this.elo.getWinRate(song.id)
            }))
            .sort((a, b) => b.rating - a.rating);
        
        const top20 = rankedSongs.slice(0, 20);
        
        // Strategy for finals:
        // 70% - Top 10 vs Top 10 (refine exact order)
        // 20% - Top 10 vs 11-20 (validate top 10)
        // 10% - Wildcard from 21-40 vs Top 20
        
        const strategy = Math.random();
        let pair = null;
        
        if (strategy < 0.7) {
            // Top 10 vs Top 10
            const top10 = top20.slice(0, 10);
            pair = this.selectPairFromPool(top10.map(s => s.id));
        }
        
        if (!pair && strategy < 0.9) {
            // Top 10 vs 11-20
            const top10 = top20.slice(0, 10);
            const next10 = top20.slice(10, 20);
            
            if (top10.length > 0 && next10.length > 0) {
                const song1 = top10[Math.floor(Math.random() * top10.length)];
                const candidates = next10.filter(s => !this.elo.hasBeenCompared(song1.id, s.id));
                
                if (candidates.length > 0) {
                    const song2 = candidates[Math.floor(Math.random() * candidates.length)];
                    pair = [song1.id, song2.id];
                }
            }
        }
        
        if (!pair) {
            // Wildcard challenge
            const wildcards = rankedSongs.slice(20, 40);
            const topCandidates = top20;
            
            if (wildcards.length > 0 && topCandidates.length > 0) {
                const wildcard = wildcards[Math.floor(Math.random() * wildcards.length)];
                const candidates = topCandidates.filter(s => !this.elo.hasBeenCompared(wildcard.id, s.id));
                
                if (candidates.length > 0) {
                    const opponent = candidates[Math.floor(Math.random() * candidates.length)];
                    pair = [wildcard.id, opponent.id];
                }
            }
        }
        
        return pair;
    }
    
    selectPairFromPool(songIds) {
        const maxAttempts = 50;
        let attempts = 0;
        
        while (attempts < maxAttempts && songIds.length >= 2) {
            const idx1 = Math.floor(Math.random() * songIds.length);
            let idx2 = Math.floor(Math.random() * songIds.length);
            
            while (idx2 === idx1) {
                idx2 = Math.floor(Math.random() * songIds.length);
            }
            
            const id1 = songIds[idx1];
            const id2 = songIds[idx2];
            
            if (!this.elo.hasBeenCompared(id1, id2) && !this.elo.shouldSkipPairing(id1, id2)) {
                return [id1, id2];
            }
            
            attempts++;
        }
        
        return null;
    }
    
    // Albums still short of their coverage target, neediest first: fewest compared songs, then biggest next song.
    // Derived from the comparison history, so undo needs no extra state. Albums whose songs keep getting skipped drop out.
    getAlbumCoverageNeeds() {
        const needs = [];
        for (const [albumId, songIds] of this.albumCoverageSongs || []) {
            const compared = songIds.filter(id => this.elo.getComparisonCount(id) > 0).length;
            if (compared >= 2) continue;
            const fresh = songIds.filter(id => this.elo.getComparisonCount(id) === 0);
            const skipped = fresh.filter(id => this.elo.getSongSkipCount(id) > 0).length;
            const candidates = fresh.filter(id => this.elo.getSongSkipCount(id) === 0);
            if (skipped >= this.albumCoverage.maxSkippedSongs || candidates.length === 0) continue;
            needs.push({ albumId, compared, songId: candidates[0] });
        }
        const order = new Map(this.allSongsArray.map((id, i) => [id, i]));
        const streams = id => this.songs.find(s => s.id === id)?.spotifyStreams || 0;
        return needs.sort((a, b) => (a.compared - b.compared) || (streams(b.songId) - streams(a.songId)) || (order.get(a.songId) - order.get(b.songId)));
    }

    // Chance this comparison should be a coverage pair: the pairs still needed spread over the slots left before each deadline
    getCoverageChance(needs, completed) {
        const { firstBy, secondBy } = this.albumCoverage;
        if (completed >= secondBy || needs.length === 0) return 0;
        const unseen = needs.filter(n => n.compared === 0).length;
        const units = needs.reduce((sum, n) => sum + (2 - n.compared), 0);
        // Each coverage pair covers two albums; pacing aims a few comparisons early so missed rolls can catch up
        const slots = deadline => Math.max(1, deadline - this.albumCoverage.slack - completed);
        const first = completed < firstBy ? Math.ceil(unseen / 2) / slots(firstBy) : 0;
        const second = Math.ceil(units / 2) / slots(secondBy);
        return Math.max(first, second);
    }

    // Pairs the best uncompared songs of two under-covered albums (one of the top 3 neediest, at random),
    // or one such song against a similarly rated popular song when only one album is left
    generateCoveragePairing() {
        if (!this.albumCoverage) return null;
        const completed = this.elo.getCompletedComparisons();
        const needs = this.getAlbumCoverageNeeds();
        if (Math.random() >= this.getCoverageChance(needs, completed)) return null;

        const pick = list => list.splice(Math.floor(Math.random() * Math.min(3, list.length)), 1)[0];
        const pool = [...needs];
        const first = pick(pool);
        const sameTier = pool.filter(n => n.compared === first.compared);
        const second = sameTier.length ? pick(sameTier) : pool[0];

        const songId = first.songId;
        const opponentId = second?.songId ||
            this.selectOpponentForWinner(songId, this.top50Array) ||
            this.selectOpponentForWinner(songId, this.allSongsArray);
        if (!opponentId) return null;
        return Math.random() < 0.5 ? [songId, opponentId] : [opponentId, songId];
    }

    // Pairs a user-requested song (when the queue says it's due) against a similarly rated opponent
    generateRequestedPairing() {
        if (!this.songRequests) return null;

        const completedComparisons = this.elo.getCompletedComparisons();
        if (!this.songRequests.shouldInject(completedComparisons)) return null;

        const songId = this.songRequests.takeNext(completedComparisons);
        if (!songId) return null;

        // Always draw from all songs so a fresh 1500-rated request works in any phase
        let opponentId = this.selectOpponentForWinner(songId, this.allSongsArray);
        if (!opponentId) {
            const songRating = this.songRatings.get(songId);
            let closestDiff = Infinity;
            for (const id of this.allSongsArray) {
                if (id === songId) continue;
                const diff = Math.abs(this.songRatings.get(id) - songRating);
                if (diff < closestDiff) {
                    closestDiff = diff;
                    opponentId = id;
                }
            }
        }
        if (!opponentId) return null;

        const entry = this.songRequests.getQueue().find(e => e.songId === songId);
        const appearancesLeft = entry ? entry.appearancesLeft : 0;
        const appearanceNumber = this.songRequests.appearancesPerRequest - appearancesLeft;
        const songTitle = this.songs.find(s => s.id === songId)?.title || songId;
        window.analytics?.trackRequestedSongShown?.(songTitle, appearanceNumber);

        return Math.random() < 0.5 ? [songId, opponentId] : [opponentId, songId];
    }

    generateNextPairing() {
        const { phase, pool, poolName } = this.getCurrentPhase();
        const completedComparisons = this.elo.getCompletedComparisons();

        // SONG REQUESTS: pre-empts winner carry-over
        const requestedPair = this.generateRequestedPairing();
        if (requestedPair) {
            this.comparisonsSinceBreak++;
            this.consecutiveWins = 0;
            return requestedPair;
        }

        // ALBUM COVERAGE: paced so every album hits its compared-song targets on time
        const coveragePair = this.generateCoveragePairing();
        if (coveragePair) {
            this.comparisonsSinceBreak++;
            return coveragePair;
        }

        // Special handling for finals mode
        if (poolName === 'finals') {
            const finalsPair = this.generateFinalsPairing();
            if (finalsPair) {
                this.comparisonsSinceBreak++;
                return finalsPair;
            }
        }
        
        // Check if we should do a cross-tier challenge (not in finals mode)
        if (poolName !== 'finals' && this.shouldDoCrossTierChallenge()) {
            const challengePair = this.generateCrossTierChallenge();
            if (challengePair) {
                this.comparisonsSinceBreak++;
                return challengePair;
            }
        }
        
        // Increase chance to include songs from classic albums in all phases
        // Phase 1: 40% chance, Phase 2-3: 50% chance, Phase 4: 45% chance
        const classicAlbumChance = phase === 1 ? 0.4 : (phase <= 3 ? 0.5 : 0.45);
        if (phase <= 4 && Math.random() < classicAlbumChance) {
            const classicPair = this.generateClassicAlbumPairing();
            if (classicPair) {
                this.comparisonsSinceBreak++;
                return classicPair;
            }
        }
        
        // Check if we should carry over the winner
        if (this.lastWinnerId && this.shouldCarryOverWinner()) {
            const opponentId = this.selectOpponentForWinner(this.lastWinnerId, pool);
            
            if (opponentId) {
                this.comparisonsSinceBreak++;
                this.shownSongs.add(opponentId);
                
                // Maintain the winner's position from the previous comparison
                if (this.lastWinnerPosition === 'b') {
                    // Winner was on right/bottom, keep it there
                    return [opponentId, this.lastWinnerId];
                } else {
                    // Winner was on left/top (or position not tracked), keep it there
                    return [this.lastWinnerId, opponentId];
                }
            }
        }
        
        // Reset counters when not carrying over
        this.consecutiveWins = 0;
        this.comparisonsSinceBreak = 0;
        this.lastWinnerPosition = null;
        
        // Generate a new pair
        const newPair = this.selectNewPair(pool);
        
        if (newPair) {
            this.comparisonsSinceBreak++;
            return newPair;
        }
        
        // Fallback: if we can't find a pair in the current pool, expand the pool
        
        // Try with all songs
        const fallbackPair = this.selectNewPair(this.allSongsArray);
        if (fallbackPair) {
            this.comparisonsSinceBreak++;
            return fallbackPair;
        }
        
        return null;
    }
    
    generateClassicAlbumPairing() {
        // Generate a pairing that includes at least one song from classic albums
        const classicSongs = this.classicAlbumArray;
        if (classicSongs.length < 2) return null;
        
        // Define albums to deprioritize
        const deprioritizedAlbums = ['v1', 'donda', 'donda2', 'v2'];
        
        // 70% chance to pair two classic album songs together (increased from 50%)
        if (Math.random() < 0.7) {
            const pair = this.selectPairFromPool(classicSongs);
            if (pair) {
                return pair;
            }
        }
        
        // Otherwise pair a classic album song with any other song (but deprioritize newer albums)
        const classicSongId = classicSongs[Math.floor(Math.random() * classicSongs.length)];
        const { pool } = this.getCurrentPhase();
        let candidates = pool.filter(id => 
            id !== classicSongId && 
            !this.elo.hasBeenCompared(classicSongId, id) &&
            !this.elo.shouldSkipPairing(classicSongId, id)
        );
        
        // Filter out songs from deprioritized albums 80% of the time
        if (Math.random() < 0.8) {
            const filteredCandidates = candidates.filter(id => {
                const song = this.songs.find(s => s.id === id);
                return song && !deprioritizedAlbums.includes(song.albumId);
            });
            if (filteredCandidates.length > 0) {
                candidates = filteredCandidates;
            }
        }
        
        if (candidates.length > 0) {
            const opponentId = candidates[Math.floor(Math.random() * candidates.length)];
            return [classicSongId, opponentId];
        }
        
        return null;
    }
    
    generatePairings() {
        // Initialize the tier system
        this.initializeSongTiers();
        
        // Pairs are generated one at a time; start with the first
        this.pairings = [];
        const firstPair = this.generateNextPairing();
        if (firstPair) {
            this.pairings.push(firstPair);
        }
    }

    // Progress-bar denominator: pairs are generated on demand, so this is an estimate
    getEstimatedTotalComparisons() {
        return Math.max(this.minComparisons, this.pairings.length + 10);
    }
    
    // ==============================
    // COMPARISON DISPLAY & PROCESSING
    // ==============================
    showNextComparison() {
        if (this.mode === 'albums') {
            this.showNextAlbumComparison();
            return;
        }

        // Generate the next pair if we're at the end; don't auto-show results
        if (this.currentPairIndex >= this.pairings.length) {
            const nextPair = this.generateNextPairing();
            if (nextPair) {
                this.pairings.push(nextPair);
            } else {
                // No more valid pairings possible
                this.ui.showSuccess('You\'ve compared all possible song combinations!');
                this.showResults('all_pairs_exhausted');
                return;
            }
        }
        
        const [songIdA, songIdB] = this.pairings[this.currentPairIndex];
        
        const songA = this.songs.find(s => s.id === songIdA);
        const songB = this.songs.find(s => s.id === songIdB);
        
        if (!songA || !songB) {
            this.currentPairIndex++;
            this.showNextComparison();
            return;
        }
        
        
        songA.rating = this.songRatings.get(songIdA);
        songB.rating = this.songRatings.get(songIdB);
        
        this.ui.displayComparison(songA, songB, this.albums);
        const completedCount = this.elo.getCompletedComparisons();
        
        // Start timer for this comparison
        if (window.analytics) {
            window.analytics.startComparisonTimer();
        }
        
        this.ui.updateProgressBar(completedCount, this.getEstimatedTotalComparisons(), completedCount);

        // Ensure buttons are enabled for interaction
        if (!this.isProcessingChoice) {
            this.ui.enableComparisonButtons();
        }
        
        // Preload next comparison's images to prevent broken pipe errors
        this.preloadNextComparison();
    }
    
    // ==============================
    // SONG CHOICE & RATING UPDATE
    // ==============================
    chooseSong(side) {
        if (this.mode === 'albums') {
            this.chooseAlbum(side);
            return;
        }
        try {
            // Prevent multiple clicks
            if (this.isProcessingChoice) {
                return;
            }
            
            // Validate inputs
            if (side !== 'a' && side !== 'b') {
                throw new Error(`Invalid side: ${side}`);
            }
            
            // Validate current pairing exists
            if (!this.pairings[this.currentPairIndex]) {
                throw new Error('No current pairing available');
            }
            
            this.isProcessingChoice = true;
            this.ui.disableComparisonButtons();
            
            // Start timing for this comparison
            const timeTaken = window.analytics ? window.analytics.endComparisonTimer() : 0;
            
            const [songIdA, songIdB] = this.pairings[this.currentPairIndex];
        const winnerId = side === 'a' ? songIdA : songIdB;
        const loserId = side === 'a' ? songIdB : songIdA;

        // Must run before anything below mutates state
        const undoState = this.captureUndoState(songIdA, songIdB, winnerId);

        // Get song details for tracking
        const winnerSong = this.songs.find(s => s.id === winnerId);
        const loserSong = this.songs.find(s => s.id === loserId);
        const winnerAlbum = this.albums.get(winnerSong?.albumId);
        const loserAlbum = this.albums.get(loserSong?.albumId);
        
        // Track analytics with detailed comparison data
        const completedCount = this.elo.getCompletedComparisons() + 1;
        if (window.analytics) {
            window.analytics.trackComparisonMade(
                completedCount,
                this.getEstimatedTotalComparisons()
            );
            
            // Track detailed song comparison
            window.analytics.trackSongComparison(
                { title: winnerSong?.title, album: winnerAlbum?.name },
                { title: loserSong?.title, album: loserAlbum?.name },
                completedCount,
                timeTaken
            );
        }
        
        // Track user's favorite songs for exploration/exploitation
        this.userFavorites.add(winnerId);
        
        // Track winner for carry-over
        if (this.lastWinnerId === winnerId) {
            this.consecutiveWins++;
        } else {
            this.consecutiveWins = 1;
        }
        this.lastWinnerId = winnerId;
        // Track which position the winner was in (a = left/top, b = right/bottom)
        this.lastWinnerPosition = (winnerId === songIdA) ? 'a' : 'b';
        
        const winnerRating = this.songRatings.get(winnerId);
        const loserRating = this.songRatings.get(loserId);
        
        
        const scoreA = winnerId === songIdA ? 1 : 0;
        const { newRatingA, newRatingB } = this.elo.updateRatings(
            this.songRatings.get(songIdA),
            this.songRatings.get(songIdB),
            scoreA,
            songIdA,
            songIdB
        );
        
        this.songRatings.set(songIdA, newRatingA);
        this.songRatings.set(songIdB, newRatingB);
        
        this.elo.recordComparison(songIdA, songIdB, winnerId);
        
        
        // Check if entering finals mode
        const completedComparisons = this.elo.getCompletedComparisons();
        if (completedComparisons === 80) {
            this.ui.showSuccess('Entering Finals Mode - Refining your top picks!');
        }
        
        // Save this comparison to history
        if (this.backButton) {
            this.backButton.saveComparison(songIdA, songIdB, winnerId, undoState);
        }
        
        this.animateChoice(side);
        
        setTimeout(() => {
            this.currentPairIndex++;
            this.ui.enableComparisonButtons();
            this.isProcessingChoice = false;
            this.showNextComparison();
        }, 500);
        
        } catch (error) {
            // Re-enable buttons on error
            this.ui.enableComparisonButtons();
            this.isProcessingChoice = false;
            
            KanyeUtils.handleError(error, 'comparison');
        }
    }
    
    skipComparison() {
        if (this.mode === 'albums') {
            this.skipAlbumComparison();
            return;
        }
        try {
            // Prevent rapid clicking
            if (this.isProcessingChoice) {
                return;
            }
            
            // Validate current pairing exists
            if (!this.pairings[this.currentPairIndex]) {
                throw new Error('No current pairing to skip');
            }
        
        this.isProcessingChoice = true;
        
        // Track analytics
        if (window.analytics) {
            window.analytics.trackComparisonSkipped(this.currentPairIndex + 1);
        }
        
        const [songIdA, songIdB] = this.pairings[this.currentPairIndex];
        this.elo.recordSkip(songIdA, songIdB);
        
        // Reset carry-over when skipping
        this.lastWinnerId = null;
        this.lastWinnerPosition = null;
        this.consecutiveWins = 0;
        
        this.currentPairIndex++;
        
        // Small delay to prevent rapid skipping
        setTimeout(() => {
            this.showNextComparison();
            this.isProcessingChoice = false;
        }, 100);
        
        } catch (error) {
            this.isProcessingChoice = false;
            KanyeUtils.handleError(error, 'comparison');
        }
    }
    
    animateChoice(side) {
        const chosenCard = side === 'a' ? 
            this.ui.elements.songCards.a.container : 
            this.ui.elements.songCards.b.container;
        
        chosenCard.classList.add('success');
        setTimeout(() => chosenCard.classList.remove('success'), 600);
    }
    
    // ==============================
    // RESULTS & RANKINGS
    // ==============================
    // completionType: 'early_exit' (user pressed I'm Done) or 'all_pairs_exhausted'
    showResults(completionType = 'early_exit') {
        if (this.mode === 'albums') {
            this.showAlbumResults();
            return;
        }
        try {
            // Check minimum comparisons
            const completedComparisons = this.elo.getCompletedComparisons();
            const unlockAt = KanyeUtils.RESULTS_UNLOCK_AT;
            if (completedComparisons < unlockAt) {
                this.ui.showWarning(`Need ${unlockAt}+ comparisons for results (${completedComparisons} done)`);
                return;
            }

            if (window.analytics) {
                window.analytics.trackScreenView('results');
                if (completionType === 'early_exit') {
                    window.analytics.trackEarlyExit(completedComparisons, this.getEstimatedTotalComparisons());
                }
            }
            
            // Validate data before processing
            if (!this.songs || !this.songRatings) {
                throw new Error('Missing song data for results');
            }
            
            const rankedSongs = this.songs
                .filter(song => song && song.id) // Filter out invalid songs
                .map(song => ({
                    ...song,
                    rating: this.songRatings.get(song.id) || 1500
                }))
                .sort(KanyeUtils.songOrder(this.elo, this.songRatings));
            
            if (rankedSongs.length === 0) {
                throw new Error('No valid songs to display');
            }
            
            const topSongs = rankedSongs.slice(0, 10);
            
            // Same ranking the export image, share text and insights use
            const topAlbums = this.getTopAlbums().slice(0, 5);
        
        
        this.ui.displayResults(topSongs, topAlbums, this.albums);
        this.ui.updateModeSwitch('songs', this.getModeStatus());
        this.ui.showScreen('results');
        window.scrollTo(0, 0);
        window.tasteCardUI?.refresh();
        
        // Track analytics
        if (window.analytics && topSongs.length > 0 && topAlbums.length > 0) {
            const topAlbum = this.albums.get(topSongs[0].albumId);
            window.analytics.trackRankingCompleted(
                completedComparisons,
                topAlbum ? topAlbum.name : 'Unknown',
                topSongs[0].title,
                completionType
            );
            
            // Track album rankings
            window.analytics.trackAlbumRanking(topAlbums.map(stats => ({
                name: stats.album?.name || 'Unknown',
                averageRating: stats.averageRating
            })));
        }
        
        // Update results headers with Kanye-themed messages
        if (window.KanyeMessages) {
            const headerEl = document.getElementById('results-header');
            const subtitleEl = document.getElementById('results-subtitle');
            
            if (headerEl) {
                headerEl.textContent = KanyeMessages.getRandomMessage('resultsHeader');
            }
            if (subtitleEl) {
                subtitleEl.textContent = KanyeMessages.getRandomMessage('resultsSubtitle');
            }
        }
        
        // Comparison count is now shown in the milestone progress
        
        // Share buttons are now handled by share-simple.js which watches for results screen
        
        // Session saving removed - no clearing needed
        
        } catch (error) {
            KanyeUtils.handleError(error, 'results');
            // Try to at least show the results screen
            this.ui.showScreen('results');
        }
    }
    
    handleKeyPress(event) {
        // Check if feedback modal is open - if so, don't handle shortcuts
        const feedbackModal = document.getElementById('feedback-modal');
        if (feedbackModal && feedbackModal.classList.contains('show')) {
            return;
        }

        const songRequestModal = document.getElementById('song-request-modal');
        if (songRequestModal && songRequestModal.classList.contains('show')) {
            return;
        }

        const tagName = event.target?.tagName;
        if (tagName === 'INPUT' || tagName === 'TEXTAREA') {
            return;
        }
        
        if (this.ui.screens.comparison.classList.contains('active')) {
            switch(event.key) {
                case 'ArrowLeft':
                case '1':
                    this.chooseSong('a');
                    break;
                case 'ArrowRight':
                case '2':
                    this.chooseSong('b');
                    break;
                case ' ':
                case 's':
                    event.preventDefault();
                    this.skipComparison();
                    break;
            }
        }
    }
    
    // Everything a choice (and the pair generated right after it) can change,
    // captured before the choice is applied so undo can rewind it exactly
    captureUndoState(songIdA, songIdB, winnerId) {
        return {
            ratings: {
                [songIdA]: this.songRatings.get(songIdA),
                [songIdB]: this.songRatings.get(songIdB)
            },
            winnerWasFavorite: this.userFavorites.has(winnerId),
            lastWinnerId: this.lastWinnerId,
            lastWinnerPosition: this.lastWinnerPosition,
            consecutiveWins: this.consecutiveWins,
            comparisonsSinceBreak: this.comparisonsSinceBreak,
            songRequests: this.songRequests?.snapshot() ?? null
        };
    }

    // Rewinds a choice made at pairIndex and discards any pairs generated after it
    restoreUndoState(entry) {
        const { songIdA, songIdB, winnerId, pairIndex, state } = entry;

        if (state.albumMode) {
            this.albumRanker?.undo();
            this.currentPairIndex = pairIndex;
            return;
        }

        for (const [songId, rating] of Object.entries(state.ratings)) {
            this.songRatings.set(songId, rating);
        }
        this.elo.removeLastComparison(songIdA, songIdB);

        if (!state.winnerWasFavorite) {
            this.userFavorites.delete(winnerId);
        }
        this.lastWinnerId = state.lastWinnerId;
        this.lastWinnerPosition = state.lastWinnerPosition;
        this.consecutiveWins = state.consecutiveWins;
        this.comparisonsSinceBreak = state.comparisonsSinceBreak;

        // Pairs after pairIndex were generated from the outcome being undone
        const discarded = this.pairings.slice(pairIndex + 1);
        this.pairings.length = pairIndex + 1;

        if (this.songRequests && state.songRequests) {
            this.songRequests.restore(state.songRequests, discarded.flat());
        }

        this.currentPairIndex = pairIndex;
    }
    
    preloadNextComparison() {
        // Preload images for the next comparison to prevent broken pipe errors
        const nextIndex = this.currentPairIndex + 1;
        if (nextIndex >= this.pairings.length) return;
        
        const [nextSongIdA, nextSongIdB] = this.pairings[nextIndex];
        const nextSongA = this.songs.find(s => s.id === nextSongIdA);
        const nextSongB = this.songs.find(s => s.id === nextSongIdB);
        
        if (nextSongA && nextSongB) {
            // Create image objects to preload
            const imgA = new Image();
            const imgB = new Image();
            
            // Get album art paths from album objects
            const albumA = this.albums.get(nextSongA.albumId);
            const albumB = this.albums.get(nextSongB.albumId);
            
            const albumArtPathA = albumA && albumA.coverArt 
                ? `assets/album-covers/${albumA.coverArt}`
                : 'assets/album-covers/placeholder.svg';
            const albumArtPathB = albumB && albumB.coverArt 
                ? `assets/album-covers/${albumB.coverArt}`
                : 'assets/album-covers/placeholder.svg';
            
            // Set sources to trigger preloading
            imgA.src = albumArtPathA;
            imgB.src = albumArtPathB;
            
        }
    }
    
    // Session methods removed - no longer saving/loading sessions
    
    restart() {
        // Start Over clears both the song and the album session
        this.setMode('songs');
        this.modeState = {};
        this.albumRanker = null;
        this.albumTierList = null;
        this.songRatings.clear();
        this.songs.forEach(song => {
            this.songRatings.set(song.id, song.initialRating);
        });
        
        this.elo = new EloRating(32);
        this.pairings = [];
        this.currentPairIndex = 0;
        this.sessionStartTime = Date.now();
        this.backButton?.clear();

        // Clear exploration/exploitation data
        this.userFavorites.clear();
        
        // Reset dynamic pairing state
        this.lastWinnerId = null;
        this.lastWinnerPosition = null;
        this.consecutiveWins = 0;
        this.comparisonsSinceBreak = 0;

        this.songRequests?.clear();
        this.tierList?.reset();
        window.tasteCardUI?.reset();
        
        this.ui.showScreen('landing');
        
        // Reset the "I'm Done" button to locked state when restarting
        if (this.ui.elements.showResultsButton) {
            this.ui.updateShowResultsButton(0);
        }
    }
    
    async exportSongsImage() {
        try {
            const exporter = new KanyeRankerExport();
            await exporter.generateSongsImage(
                this.getTopSongs(),
                this.albums,
                this.ui.elements.exportCanvas
            );
        } catch (error) {
            KanyeUtils.handleError(error, 'export');
        }
    }
    
    async exportAlbumsImage() {
        try {
            const topAlbums = this.getTopAlbums();
            const exporter = new KanyeRankerExport();
            await exporter.generateAlbumsImage(
                topAlbums,
                this.ui.elements.exportCanvas
            );
        } catch (error) {
            KanyeUtils.handleError(error, 'export');
        }
    }
    
    // ==============================
    // UTILITY METHODS & HELPERS
    // ==============================
    getTopSongs(limit = 20) {
        return this.songs
            .map(song => ({
                ...song,
                rating: this.songRatings.get(song.id)
            }))
            .sort(KanyeUtils.songOrder(this.elo, this.songRatings))
            .slice(0, Math.min(limit, this.songs.length));
    }
    
    // The single album ranking: results screen, export image, share text and insights
    // all read from here. Percentile cut-offs use only songs the user has compared.
    getTopAlbums(limit = 10) {
        const rankedSongs = this.songs
            .map(song => ({
                ...song,
                rating: this.songRatings.get(song.id),
                comparisonCount: this.elo.getComparisonCount(song.id)
            }))
            .filter(song => song.comparisonCount > 0)
            .sort(KanyeUtils.songOrder(this.elo, this.songRatings));
        
        // Calculate percentile thresholds
        const sortedRatings = rankedSongs.map(s => s.rating).sort((a, b) => b - a);
        const top20PercentileRating = sortedRatings[Math.floor(sortedRatings.length * 0.2)] || 1500;
        const top40PercentileRating = sortedRatings[Math.floor(sortedRatings.length * 0.4)] || 1500;
        
        const albumStats = new Map();
        
        // Only count songs that have actually been compared
        rankedSongs.forEach(song => {
            if (!albumStats.has(song.albumId)) {
                albumStats.set(song.albumId, {
                    totalRating: 0,
                    songCount: 0,
                    comparedSongCount: 0,
                    topSongsCount: 0,
                    goodSongsCount: 0,
                    songs: [],
                    album: this.albums.get(song.albumId)
                });
            }
            const stats = albumStats.get(song.albumId);
            stats.totalRating += song.rating;
            stats.songCount++;
            stats.comparedSongCount++;
            stats.songs.push(song);
            
            // Count highly ranked songs
            if (song.rating >= top20PercentileRating) {
                stats.topSongsCount++;
            }
            if (song.rating >= top40PercentileRating) {
                stats.goodSongsCount++;
            }
        });
        
        // Minimum threshold: album must have at least 2 compared songs to be ranked
        const minComparedSongs = 2;
        
        return Array.from(albumStats.values())
            .filter(stats => stats.comparedSongCount >= minComparedSongs)
            .map(stats => {
                // Calculate average and median ratings
                const averageRating = stats.totalRating / stats.songCount;
                const sortedSongRatings = stats.songs.map(s => s.rating).sort((a, b) => b - a);
                const medianRating = sortedSongRatings[Math.floor(sortedSongRatings.length / 2)];
                
                // Calculate quality score
                const topSongsRatio = stats.topSongsCount / Math.max(stats.songCount, 1);
                const goodSongsRatio = stats.goodSongsCount / Math.max(stats.songCount, 1);
                
                const normalizedAvg = (averageRating - 1000) / 1000;
                const normalizedMedian = (medianRating - 1000) / 1000;
                
                const qualityScore = 
                    (normalizedAvg * 0.4) +
                    (normalizedMedian * 0.3) +
                    (topSongsRatio * 0.2) +
                    (goodSongsRatio * 0.1);
                
                const songCountPenalty = Math.min(1, stats.comparedSongCount / 5);
                const finalScore = qualityScore * (0.8 + 0.2 * songCountPenalty);
                
                return {
                    ...stats,
                    averageRating,
                    medianRating,
                    topSongsRatio,
                    goodSongsRatio,
                    qualityScore,
                    finalScore
                };
            })
            // Stable: albums on the same score stay in the order of their best song (rankedSongs above)
            .sort((a, b) => b.finalScore - a.finalScore)
            .slice(0, limit);
    }

    // Tier list input, best first (TierListCore ranks equal scores in the order given): compared songs
    // scored by rating, in the Top 10's order; every album, scored by the album ranking when it
    // qualifies (2+ compared songs) and in that ranking's order, then the unscored ones in release order
    getTierListItems(kind) {
        if (kind === 'albums' && this.mode === 'albums' && this.albumRanker) {
            return this.albumRanker.ranked();
        }
        if (kind === 'albums') {
            const ranked = this.getTopAlbums(Infinity)
                .filter(stats => stats.album)
                .map(stats => ({ id: stats.album.id, score: stats.finalScore }));
            const scored = new Set(ranked.map(item => item.id));
            const unranked = Array.from(this.albums.keys())
                .filter(id => !scored.has(id))
                .map(id => ({ id, score: null }));
            return [...ranked, ...unranked];
        }
        return this.songs
            .filter(song => this.elo.getComparisonCount(song.id) > 0)
            .sort(KanyeUtils.songOrder(this.elo, this.songRatings))
            .map(song => ({ id: song.id, score: this.songRatings.get(song.id) }));
    }
    
    // ==============================
    // SESSION MANAGEMENT
    // ==============================
    // Comparisons done in the current mode (album picks in album mode)
    comparisonsDone() {
        return this.mode === 'albums' && this.albumRanker ? this.albumRanker.completed() : this.elo.getCompletedComparisons();
    }

    // ==============================
    // ALBUM MODE: albums head to head. The album and song sessions live side by side,
    // and the results pages switch between them; only Start Over throws either away
    // ==============================

    // Switches the active mode, parking the other mode's pick counter and undo history
    setMode(mode) {
        if (mode === this.mode) return;
        this.modeState[this.mode] = { pairIndex: this.currentPairIndex, history: this.backButton?.history || [] };
        this.mode = mode;
        const saved = this.modeState[mode] || { pairIndex: 0, history: [] };
        this.currentPairIndex = saved.pairIndex;
        this.backButton?.setHistory(saved.history);
        this.isProcessingChoice = false;
        document.body.classList.toggle('album-mode', mode === 'albums');
        this.ui.setProgressMode(mode);

        // Drop ?mode=albums once songs are active, so a refresh doesn't land back in album mode
        if (mode === 'songs') {
            const url = new URL(window.location.href);
            if (url.searchParams.has('mode')) {
                url.searchParams.delete('mode');
                url.searchParams.delete('from');
                window.history.replaceState(null, '', url);
            }
        }
    }

    // Starts album mode, or picks up the album session where it left off
    startAlbumRanking(source = 'button') {
        try {
            if (typeof AlbumRankerCore === 'undefined' || !this.albums.size) {
                throw new Error('Album mode is unavailable');
            }
            if (!this.albumRanker) {
                this.albumRanker = new AlbumRankerCore(Array.from(this.albums.keys()));
                this.albumTierList = typeof TierListCore !== 'undefined' ? new TierListCore() : null;
                this.modeState.albums = { pairIndex: 0, history: [] };
                this.preloadAlbumCovers();
                window.analytics?.trackAlbumModeStarted(source);
            }
            this.setMode('albums');
            window.analytics?.trackScreenView('comparison');
            this.ui.showScreen('comparison');
            window.scrollTo(0, 0);
            this.showNextComparison();
        } catch (error) {
            KanyeUtils.handleError(error, 'initialization');
        }
    }

    // Songs from the results switch: results if unlocked, otherwise continue (or start) ranking songs
    openSongMode() {
        if (!this.pairings.length) {
            this.startRanking();
            return;
        }
        this.setMode('songs');
        if (this.elo.getCompletedComparisons() >= KanyeUtils.RESULTS_UNLOCK_AT) {
            this.showResults('mode_switch');
        } else {
            this.ui.showScreen('comparison');
            window.scrollTo(0, 0);
            this.showNextComparison();
        }
    }

    // Albums from the results switch: album results if unlocked, otherwise continue (or start) album picks
    openAlbumMode() {
        if ((this.albumRanker?.completed() || 0) >= KanyeUtils.ALBUM_TIER_UNLOCK_AT) {
            this.showAlbumResults();
        } else {
            this.startAlbumRanking('results');
        }
    }

    // Status line under each tab of the results Songs / Albums switch
    getModeStatus() {
        const songs = this.elo.getCompletedComparisons();
        const albums = this.albumRanker?.completed() || 0;
        const songUnlock = KanyeUtils.RESULTS_UNLOCK_AT;
        const albumUnlock = KanyeUtils.ALBUM_TIER_UNLOCK_AT;
        return {
            songs: songs >= songUnlock ? 'Your Top 10' : this.pairings.length ? `${songs}/${songUnlock} picks` : 'Rank songs',
            albums: albums >= albumUnlock ? `All ${this.albums.size} ranked` : this.albumRanker ? `${albums}/${albumUnlock} picks` : 'Head to head'
        };
    }

    // The album results page: all albums ranked by their head-to-head rating
    showAlbumResults() {
        const done = this.albumRanker?.completed() || 0;
        const unlockAt = KanyeUtils.ALBUM_TIER_UNLOCK_AT;
        if (done < unlockAt) {
            this.ui.showWarning(`Need ${unlockAt}+ picks for your album ranking (${done} done)`);
            return;
        }
        this.setMode('albums');
        const ranked = this.albumRanker.ranked()
            .map(({ id, score }) => ({ album: this.albums.get(id), score }));
        this.ui.displayAlbumRanking(ranked, done);
        this.ui.updateModeSwitch('albums', this.getModeStatus());
        window.analytics?.trackScreenView('album_results');
        this.ui.showScreen('albumResults');
        window.scrollTo(0, 0);
    }

    // Album covers are all needed within the first 9 picks, so fetch them up front
    preloadAlbumCovers() {
        this.albums.forEach(album => {
            if (album.coverArt) new Image().src = `assets/album-covers/${album.coverArt}`;
        });
    }

    showNextAlbumComparison() {
        const pair = this.albumRanker?.current();
        if (!pair) {
            this.ui.showSuccess("You've compared every pair of albums!");
            this.showAlbumResults();
            return;
        }
        const [albumA, albumB] = pair.map(id => this.albums.get(id));
        this.ui.displayAlbumComparison(albumA, albumB, this.getAlbumHighlights(albumA.id), this.getAlbumHighlights(albumB.id));
        const done = this.albumRanker.completed();
        this.ui.updateProgressBar(done, 0, done);
        if (!this.isProcessingChoice) this.ui.enableComparisonButtons();
    }

    chooseAlbum(side) {
        if (this.isProcessingChoice || (side !== 'a' && side !== 'b')) return;
        const pair = this.albumRanker?.current();
        if (!pair) return;
        const winnerId = side === 'a' ? pair[0] : pair[1];
        const loserId = side === 'a' ? pair[1] : pair[0];

        this.isProcessingChoice = true;
        this.ui.disableComparisonButtons();
        this.albumRanker.choose(winnerId);

        window.analytics?.trackAlbumComparisonMade(
            this.albumRanker.completed(),
            this.albums.get(winnerId)?.name,
            this.albums.get(loserId)?.name
        );
        this.backButton?.saveComparison(pair[0], pair[1], winnerId, { albumMode: true });
        this.animateChoice(side);

        setTimeout(() => {
            this.currentPairIndex++;
            this.ui.enableComparisonButtons();
            this.isProcessingChoice = false;
            this.showNextComparison();
        }, 500);
    }

    skipAlbumComparison() {
        if (this.isProcessingChoice || !this.albumRanker?.current()) return;
        this.isProcessingChoice = true;
        window.analytics?.trackComparisonSkipped(this.currentPairIndex + 1, 'albums');
        this.albumRanker.skip();
        this.currentPairIndex++;
        setTimeout(() => {
            this.showNextComparison();
            this.isProcessingChoice = false;
        }, 100);
    }

    // An album's three most-streamed songs plus how many more are in the ranker, shown on its card as a memory jog
    getAlbumHighlights(albumId) {
        if (!this.albumHighlights.has(albumId)) {
            const songs = this.songs
                .filter(song => song.albumId === albumId)
                .sort((a, b) => (b.spotifyStreams || 0) - (a.spotifyStreams || 0));
            const top = songs.slice(0, 3).map(song => KanyeUtils.getCensoredTitle(song.title)).join(' · ');
            const more = songs.length - 3;
            this.albumHighlights.set(albumId, more > 0 ? `${top} +${more}\u00a0more` : top);
        }
        return this.albumHighlights.get(albumId);
    }

    continueRanking() {
        
        // Track analytics
        if (window.analytics) {
            window.analytics.trackContinueRanking(this.elo.getCompletedComparisons());
        }
        
        // Push the progress bar's estimated total out; results stay unlocked
        this.minComparisons = this.elo.getCompletedComparisons() + 20;
        
        // Return to comparison screen
        this.ui.showScreen('comparison');
        
        // Continue with next comparison
        this.showNextComparison();
        
        // Session saving removed - no need to save
    }
}

// Make KanyeRankerApp globally available
window.KanyeRankerApp = KanyeRankerApp;

// Don't auto-initialize here - let app-init.js handle it

// Global error handler
window.addEventListener('error', (event) => {
    if (window.analytics) {
        const file = (event.filename || '').split('/').pop();
        window.analytics.trackError(event.message, `${file}:${event.lineno}`);
    }
});

// Unhandled promise rejection handler
window.addEventListener('unhandledrejection', (event) => {
    if (window.analytics) {
        const reason = event.reason?.message || String(event.reason);
        window.analytics.trackError(reason, 'unhandled_rejection');
    }
});