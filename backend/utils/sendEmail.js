import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import EmailLog from '../models/EmailLog.js';

dotenv.config();

// Modified sendEmail function to include the message in the email body

async function sendEmail(to, subject, message, options = {}) {
    console.log('===== EMAIL SENDING PROCESS STARTED =====');
    console.log(`Attempt to send email to: ${to}`);
    console.log(`Email subject: ${subject}`);
    console.log(`Email message length: ${message?.length || 0} characters`);
    console.log(`Email options:`, JSON.stringify(options, null, 2));
    
    try {
        // Input validation with detailed logging
        if (!to || !subject || !message) {
            console.error('❌ ERROR: Missing required parameters for email:');
            console.error(`- To: ${to ? '✓' : '❌'}`);
            console.error(`- Subject: ${subject ? '✓' : '❌'}`);
            console.error(`- Message: ${message ? '✓' : '❌'}`);
            return { success: false, error: "Missing required parameters" };
        }
        
        if (!validateEmail(to)) {
            console.error(`❌ ERROR: Invalid email address format: "${to}"`);
            return { success: false, error: "Invalid email address" };
        }

        // Default options with logging
        const {
            userId = null,
            clientName = "",
            amount = null,
            dueDate = "",
            companyName = "Your Business",
            companyLogo = ""
        } = options;

        console.log(`Email configuration:`);
        console.log(`- To: ${to}`);
        console.log(`- Subject: ${subject}`);
        console.log(`- UserId: ${userId || 'not provided'}`);
        console.log(`- Client: ${clientName || 'not specified'}`);
        console.log(`- Amount: ${amount || 'not specified'}`);

        // Format HTML content - FIXED to include the message
        const htmlContent = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>${subject}</title>
            <style>
                body {
                    font-family: Arial, sans-serif;
                    line-height: 1.6;
                    color: #333;
                    margin: 0;
                    padding: 0;
                }
                .container {
                    max-width: 600px;
                    margin: 0 auto;
                    padding: 20px;
                }
                .header {
                    background-color: #f8f9fa;
                    padding: 20px;
                    text-align: center;
                    border-bottom: 1px solid #dee2e6;
                }
                .content {
                    padding: 20px;
                }
                .footer {
                    background-color: #f8f9fa;
                    padding: 20px;
                    text-align: center;
                    font-size: 12px;
                    color: #6c757d;
                    border-top: 1px solid #dee2e6;
                }
                .due-details {
                    background-color: #f8f9fa;
                    padding: 15px;
                    margin: 20px 0;
                    border-radius: 5px;
                }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    ${companyLogo ? `<img src="${companyLogo}" alt="${companyName}" style="max-height: 50px;">` : ''}
                    <h2>${companyName}</h2>
                </div>
                <div class="content">
                    <p>Dear ${clientName || 'Valued Client'},</p>
                    
                    <!-- FIXED: Insert the actual message content here -->
                    <div class="message-content">
                        ${message}
                    </div>
                    
                    <!-- Due details section - only show if amount is provided -->
                    ${amount ? `
                    <div class="due-details">
                        <h3>Payment Details</h3>
                        <p><strong>Amount Due:</strong> ₹${amount}</p>
                        ${dueDate ? `<p><strong>Due Date:</strong> ${dueDate}</p>` : ''}
                    </div>
                    ` : ''}
                    
                    <p>Thank you for your business.</p>
                    <p>Best regards,<br>${companyName}</p>
                </div>
                <div class="footer">
                    <p>This is an automated payment reminder.</p>
                    <p>&copy; ${new Date().getFullYear()} ${companyName}. All rights reserved.</p>
                </div>
            </div>
        </body>
        </html>
        `;

        // Log environment variables (without showing passwords)
        console.log('Email service configuration:');
        console.log(`- EMAIL_SERVICE: ${process.env.EMAIL_SERVICE || 'not set (defaulting to gmail)'}`);
        console.log(`- EMAIL_USER: ${process.env.EMAIL_USER ? '✓ configured' : '❌ missing'}`);
        console.log(`- EMAIL_PASSWORD: ${process.env.EMAIL_PASSWORD ? '✓ configured' : '❌ missing'}`);

        // Get email config from environment variables
        const emailService = process.env.EMAIL_SERVICE || 'gmail';
        const emailUser = process.env.EMAIL_USER;
        const emailPassword = process.env.EMAIL_PASSWORD;

        // Verify credentials before attempting to send
        if (!emailUser || !emailPassword) {
            console.error('❌ CRITICAL ERROR: Missing email credentials in environment variables');
            console.error('This will prevent ALL emails from being sent');
            return { 
                success: false, 
                error: "Email service not properly configured. Check EMAIL_USER and EMAIL_PASSWORD environment variables." 
            };
        }

        console.log(`Creating transporter using email service: ${emailService}`);

        // Configure the email transport (using nodemailer)
        const transporter = nodemailer.createTransport({
            service: emailService,
            auth: {
                user: emailUser,
                pass: emailPassword
            }
        });

        // Test the connection with improved error reporting
        try {
            console.log('Verifying SMTP connection...');
            await transporter.verify();
            console.log('✓ SMTP connection verified successfully');
        } catch (verifyError) {
            console.error('❌ SMTP connection verification FAILED:');
            console.error(`Error name: ${verifyError.name}`);
            console.error(`Error message: ${verifyError.message}`);
            console.error(`Error code: ${verifyError.code || 'none'}`);
            console.error(`Error command: ${verifyError.command || 'none'}`);
            
            // Check for common SMTP errors
            if (verifyError.code === 'EAUTH') {
                console.error('This appears to be an authentication error. Please check credentials.');
            } else if (verifyError.code === 'ESOCKET') {
                console.error('This appears to be a network connectivity issue.');
            }
            
            return { 
                success: false, 
                error: `SMTP connection failed: ${verifyError.message}` 
            };
        }

        // Setup email data
        const mailOptions = {
            from: `"${companyName}" <${emailUser}>`,
            to: to,
            subject: subject,
            text: stripHtml(message), // Fallback plain text version
            html: htmlContent
        };

        // Send the email with detailed logging
        console.log('⚡ Attempting to send email now...');
        console.log(`From: "${companyName}" <${emailUser}>`);
        console.log(`To: ${to}`);
        
        const info = await transporter.sendMail(mailOptions);
        console.log(`✓ Email sent successfully!`);
        console.log(`- Message ID: ${info.messageId}`);
        console.log(`- Response: ${info.response || 'No response details'}`);

        // Log the email sending to the database
        try {
            console.log('Saving email log to database...');
            
            // Create detailed log entry
            const logEntry = new EmailLog({
                userId: userId,
                recipient: to,
                subject: subject,
                status: 'sent',
                messageId: info.messageId,
                sentAt: new Date(),
                emailService: emailService,
                recipientType: options.recipientType || 'client'
            });
            
            await logEntry.save();
            console.log('✓ Email log saved to database successfully');
        } catch (logError) {
            console.error('❌ Error saving email log:', logError.message);
            console.error('Stack:', logError.stack);
            // Continue even if logging fails - the email was still sent
        }

        console.log('===== EMAIL SENDING PROCESS COMPLETED SUCCESSFULLY =====');
        return { success: true, messageId: info.messageId };
        
    } catch (error) {
        console.error('❌ EMAIL SENDING FAILED:');
        console.error(`Error name: ${error.name}`);
        console.error(`Error message: ${error.message}`);
        console.error(`Stack trace: ${error.stack}`);

        // Additional detailed error analysis
        if (error.code === 'ECONNECTION') {
            console.error('This appears to be a connection issue. Check network and firewall settings.');
        } else if (error.responseCode) {
            console.error(`SMTP response code: ${error.responseCode}`);
            console.error(`SMTP response: ${error.response || 'none'}`);
        }

        // Log the error to the database
        try {
            console.log('Logging email failure to database...');
            
            await new EmailLog({
                userId: options.userId || null,
                recipient: to,
                subject: subject,
                status: 'failed',
                error: error.message,
                errorDetails: JSON.stringify({
                    name: error.name,
                    code: error.code,
                    command: error.command,
                    responseCode: error.responseCode,
                    response: error.response
                }),
                sentAt: new Date()
            }).save();
            
            console.log('✓ Failed email attempt logged to database');
        } catch (logError) {
            console.error('❌ Error saving email failure log:', logError.message);
        }

        console.log('===== EMAIL SENDING PROCESS FAILED =====');
        return { 
            success: false, 
            error: error.message 
        };
    }
}

// No changes to these helper functions
function validateEmail(email) {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email);
}

function stripHtml(html) {
    return html.replace(/<[^>]*>?/gm, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export default sendEmail;