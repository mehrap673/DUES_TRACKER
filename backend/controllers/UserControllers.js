
import User from '../models/User.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../routes/config.js';
import passport from 'passport';


// Initiate Google OAuth authentication
export const googleAuth = passport.authenticate('google', {
  scope: ['profile', 'email']
});

// Google OAuth callback handler
export const googleCallback = (req, res, next) => {
  passport.authenticate('google', { session: false }, (err, user) => {
    if (err) {
      console.error('Google authentication error:', err);
      return res.redirect('/login?error=' + encodeURIComponent(err.message || 'google_auth_failed'));
    }

    if (!user) {
      return res.redirect('/login?error=user_not_found');
    }

    // Create JWT token with role included
    const token = jwt.sign(
      { id: user._id, role: user.role || 'user' },
      config.jwtSecret,
      { expiresIn: config.jwtExpiration }
    );

    // Include user information for frontend
    const userData = {
      id: user._id,
      name: user.name,
      email: user.email,
      picture: user.picture,
      role: user.role || 'user',
      stats: user.stats,
      preferences: user.preferences
    };

    // Convert user data to base64 to include in redirect URL
    const encodedUserData = Buffer.from(JSON.stringify(userData)).toString('base64');

    // Redirect to the auth success handler component with token and user data
    return res.redirect(`${config.frontendUrl}/auth/success?token=${token}&userData=${encodedUserData}`);

  })(req, res, next);
};

// Link Google account to existing user
export const linkGoogleAccount = async (req, res) => {
  try {
    // User must be already authenticated
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Check if another user already has this Google ID
    if (req.body.googleId) {
      const existingGoogleUser = await User.findOne({
        googleId: req.body.googleId,
        _id: { $ne: req.user.id }
      });

      if (existingGoogleUser) {
        return res.status(400).json({
          message: 'This Google account is already linked to another user'
        });
      }
    }

    // Update user with Google ID from the auth process
    user.googleId = req.body.googleId;
    if (req.body.picture) {
      user.picture = req.body.picture;
    }

    await user.save();

    res.status(200).json({
      message: 'Google account linked successfully',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        picture: user.picture,
        stats: user.stats,
        preferences: user.preferences
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Unlink Google account
export const unlinkGoogleAccount = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Check if user has a password before unlinking
    if (!user.password) {
      return res.status(400).json({
        message: 'Cannot unlink Google account. Please set a password first.'
      });
    }

    // Remove Google ID
    user.googleId = undefined;
    await user.save();

    res.status(200).json({ message: 'Google account unlinked successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const register = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'User already exists' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create new user
    const newUser = new User({
      name,
      email,
      password: hashedPassword
    });

    await newUser.save();

    // Create JWT token
    const token = jwt.sign(
      { id: newUser._id },
      config.jwtSecret,
      { expiresIn: config.jwtExpiration }
    );

    res.status(201).json({
      token,
      user: {
        id: newUser._id,
        name: newUser.name,
        email: newUser.email
      }
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};


export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Check if user exists
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    // Validate password
    const isMatch = bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    // Create JWT token - FIXED to use config.jwtSecret
    const token = jwt.sign(
      { id: user._id, role: user.role || 'user' }, // Include role for consistency
      config.jwtSecret,
      { expiresIn: config.jwtExpiration }
    );

    res.status(200).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role || 'user',
        picture: user.picture,
        stats: user.stats,
        preferences: user.preferences
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.status(200).json(user);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const { name, email } = req.body;

    // Check if email is taken by another user
    if (email) {
      const existingUser = await User.findOne({ email, _id: { $ne: req.user.id } });
      if (existingUser) {
        return res.status(400).json({ message: 'Email already in use' });
      }
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user.id,
      { name, email },
      { new: true }
    ).select('-password');

    if (!updatedUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.status(200).json(updatedUser);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    // Get user with password
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Validate current password
    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }

    // Hash new password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    // Update password
    user.password = hashedPassword;
    await user.save();

    res.status(200).json({ message: 'Password updated successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
