// auth/googleAuth.js
import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import User from '../models/User.js';

// Configure Google Strategy
const setupGoogleAuth = () => {
    passport.use(
        new GoogleStrategy(
            {
                clientID: process.env.GOOGLE_CLIENT_ID,
                clientSecret: process.env.GOOGLE_CLIENT_SECRET,
                callbackURL: "/api/auth/google/callback", // Make sure this matches the route
                scope: ['profile', 'email']
            },
            async (accessToken, refreshToken, profile, done) => {
                try {
                    // Check if user already exists in our database
                    let user = await User.findOne({ email: profile.emails[0].value });

                    if (user) {
                        // If user exists but doesn't have googleId, add it
                        if (!user.googleId) {
                            user.googleId = profile.id;
                            user.picture = profile.photos[0].value;
                            await user.save();
                        }
                        return done(null, user);
                    } else {
                        // Create a new user with Google data
                        const newUser = new User({
                            name: profile.displayName,
                            email: profile.emails[0].value,
                            googleId: profile.id,
                            picture: profile.photos[0].value,
                            role: 'user', // Set default role
                            // Initialize with default stats and preferences
                            stats: {
                                totalDues: 0,
                                totalClients: 0,
                                totalDueAmount: 0,
                                paidAmount: 0,
                                pendingAmount: 0,
                                overdueAmount: 0,
                                recoveryRate: 0
                            },
                            preferences: {
                                reminderSettings: true,
                                defaultDueDays: 30,
                                currency: 'USD'
                            }
                        });

                        await newUser.save();
                        return done(null, newUser);
                    }
                } catch (error) {
                    return done(error, false);
                }
            }
        )
    );

    // Serialize and deserialize user
    passport.serializeUser((user, done) => {
        done(null, user.id);
    });

    passport.deserializeUser(async (id, done) => {
        try {
            const user = await User.findById(id);
            done(null, user);
        } catch (error) {
            done(error, null);
        }
    });
};

export default setupGoogleAuth;