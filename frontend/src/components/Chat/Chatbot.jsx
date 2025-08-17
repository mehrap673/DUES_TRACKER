import React, { useState, useEffect, useRef } from 'react';
import { Send, Bot, User, Clock, Sparkles, Info, MoreHorizontal, ChevronDown, X, Settings } from 'lucide-react';
import axios from 'axios';
import { useConfigStore } from '../../store/configStore';
import ReactMarkdown from 'react-markdown';


const Chatbot = () => {
  const [messages, setMessages] = useState([
    { id: 1, sender: 'bot', content: 'Hello! Welcome to Dues Tracker. How can I help you today?', timestamp: new Date().toISOString() }
  ]);
  const [newMessage, setNewMessage] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [botSettings, setBotSettings] = useState({
    responseTone: 'friendly',
    sendReminders: true
  });
  const [isTyping, setIsTyping] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [error, setError] = useState(null);
  const [selectionOptions, setSelectionOptions] = useState(null);
  const [inputType, setInputType] = useState('text');

  const messageEndRef = useRef(null);
  const chatContainerRef = useRef(null);
  const backendUrl = useConfigStore(state => state.backendUrl);

  useEffect(() => {
    scrollToBottom();
  }, [messages, selectionOptions]);

  const scrollToBottom = () => {
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // Function to fetch response from the backend API
  const fetchBotResponse = async (userQuery) => {
    try {
      setIsTyping(true);

      // Get the authentication token from localStorage or wherever you store it
      const token = localStorage.getItem('token');

      if (!token) {
        throw new Error('Authentication token not found');
      }

      const response = await axios.post(
        `${backendUrl}/api/chatbot/query`,
        { query: userQuery },
        {
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          }
        }
      );

      console.log('Backend response:', response.data); // Debug logging

      // Check if the response contains systemMessage with options
      if (response.data.systemMessage && response.data.systemMessage.options) {
        // Set selection options to display
        setSelectionOptions(response.data.systemMessage);
        setInputType('selection');
        
        // Return the message to display
        return response.data.response || response.data.systemMessage.message;
      } 
      // Check if the response has a systemInstruction
      else if (response.data.systemInstruction) {
        const instruction = response.data.systemInstruction;
        
        if (instruction.options) {
          // Set selection options to display
          setSelectionOptions(instruction);
          setInputType('selection');
        } else if (instruction.inputType) {
          // Set specific input type (date, number, etc.)
          setInputType(instruction.inputType);
        } else {
          // Reset to default if no specific input type
          setInputType('text');
        }
        
        // Return the message to display
        return instruction.message || response.data.response;
      } else {
        // Reset options if none in response
        setSelectionOptions(null);
        setInputType('text');
        return response.data.response;
      }
    } catch (err) {
      console.error('Error fetching bot response:', err);
      setError(err.response?.data?.message || err.message || 'Failed to get response');
      setSelectionOptions(null);
      setInputType('text');
      return botSettings.responseTone === 'friendly'
        ? "I'm sorry, I encountered an error processing your request. Please try again later."
        : "Error processing request. Try again later.";
    } finally {
      setIsTyping(false);
    }
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    if (!newMessage.trim()) return;

    // Add user message
    const userMessage = {
      id: messages.length + 1,
      sender: 'user',
      content: newMessage,
      timestamp: new Date().toISOString()
    };

    setMessages(prevMessages => [...prevMessages, userMessage]);
    const userQuery = newMessage;
    setNewMessage('');
    
    // Generate bot response
    setIsTyping(true);

    try {
      const botResponse = await fetchBotResponse(userQuery);

      setMessages(prevMessages => [...prevMessages, {
        id: prevMessages.length + 1,
        sender: 'bot',
        content: botResponse,
        timestamp: new Date().toISOString()
      }]);
    } catch (err) {
      console.error('Error in handleSend:', err);
      // Error is already handled in fetchBotResponse
    } finally {
      setIsTyping(false);
    }
  };

  const handleOptionSelect = async (optionId, optionLabel) => {
    console.log(`Selected option: ${optionLabel} (ID: ${optionId})`); // Debug logging
    
    // Add user message showing what they selected
    const userMessage = {
      id: messages.length + 1,
      sender: 'user',
      content: optionLabel,
      timestamp: new Date().toISOString()
    };

    setMessages(prevMessages => [...prevMessages, userMessage]);
    
    // Clear selection options after selection
    setSelectionOptions(null);
    setInputType('text');

    // Generate bot response based on the selected option
    setIsTyping(true);

    try {
      const botResponse = await fetchBotResponse(optionId);

      setMessages(prevMessages => [...prevMessages, {
        id: prevMessages.length + 1,
        sender: 'bot',
        content: botResponse,
        timestamp: new Date().toISOString()
      }]);
    } catch (err) {
      console.error('Error in handleOptionSelect:', err);
    } finally {
      setIsTyping(false);
    }
  };

  const formatTimestamp = (timestamp) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const handleQuickReply = (text) => {
    setNewMessage(text);
    setTimeout(() => handleSend(), 100);
  };

  // Quick replies based on our backend commands
  const quickReplies = [
    "List my dues",
    "Add a new client",
    "Add a new due",
    "Update due status"
  ];

  // Format message content with markdown
  const formatMessageContent = (content) => {
    // If the message is from the user, just return the plain text
    if (!content) return '';

    // Custom renderer for markdown with compact formatting
    const components = {
      // Add custom renderers for specific markdown elements with reduced margins
      p: ({ children }) => <p className="mb-1">{children}</p>,
      strong: ({ children }) => <span className="font-bold">{children}</span>,
      em: ({ children }) => <span className="italic">{children}</span>,
      h1: ({ children }) => <h1 className="text-xl font-bold mb-1">{children}</h1>,
      h2: ({ children }) => <h2 className="text-lg font-bold mb-1">{children}</h2>,
      h3: ({ children }) => <h3 className="text-base font-bold mb-1">{children}</h3>,
      ul: ({ children }) => <ul className="list-disc pl-5 mb-2">{children}</ul>,
      ol: ({ children }) => <ol className="list-decimal pl-5 mb-0">{children}</ol>,
      li: ({ children }) => <li className="mb-0.1">{children}</li>,
      a: ({ href, children }) => <a href={href} className="text-blue-600 hover:underline" target="_blank" rel="noopener noreferrer">{children}</a>
    };

    return (
      <ReactMarkdown components={components}>
        {content}
      </ReactMarkdown>
    );
  };

  // Display error message if there's an error
  const renderError = () => {
    if (!error) return null;

    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-3 mb-4 text-red-700 text-sm flex items-start">
        <div className="flex-shrink-0 mt-0.5">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
          </svg>
        </div>
        <div className="ml-2">{error}</div>
        <button
          className="ml-auto flex-shrink-0"
          onClick={() => setError(null)}
        >
          <X size={16} />
        </button>
      </div>
    );
  };

  // Render selection options if available
  const renderSelectionOptions = () => {
    if (!selectionOptions || !selectionOptions.options) return null;

    return (
      <div className="max-w-3xl mx-auto mb-4 animate-fadeIn">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm selection-options">
          <p className="text-sm text-slate-700 mb-3 font-medium">{selectionOptions.message}</p>
          <div className="flex flex-wrap gap-2">
            {selectionOptions.options.map((option, index) => (
              <button
                key={index}
                onClick={() => handleOptionSelect(option.id, option.label)}
                className="text-sm bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 px-3 py-2 rounded-lg border border-slate-200 hover:border-blue-200 transition-colors shadow-sm flex items-center option-button"
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // Determine the appropriate input field based on the current input type
  const renderInputField = () => {
    switch (inputType) {
      case 'date':
        return (
          <input
            type="date"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            className="w-full pl-5 pr-16 py-3 border border-slate-300 rounded-full focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 shadow-sm text-slate-700"
            placeholder="Select a date"
          />
        );
      case 'number':
        return (
          <input
            type="number"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            className="w-full pl-5 pr-16 py-3 border border-slate-300 rounded-full focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 shadow-sm text-slate-700"
            placeholder="Enter a number"
          />
        );
      case 'selection':
        return (
          <div className="flex items-center w-full px-5 py-3 border border-blue-200 bg-blue-50 rounded-full text-sm text-blue-700">
            <Info size={16} className="mr-2 text-blue-500" />
            Please select an option above
          </div>
        );
      default:
        return (
          <input
            type="text"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            className="w-full pl-5 pr-16 py-3 border border-slate-300 rounded-full focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 shadow-sm text-slate-700"
            placeholder="Type your message..."
          />
        );
    }
  };

  return (
    <div className="h-full flex flex-col bg-slate-50 rounded-xl overflow-hidden shadow-lg">
      {/* Chat Header */}
      <div className="bg-white border-b border-slate-200">
        <div className="px-4 py-3 flex justify-between items-center">
          <div className="flex items-center space-x-3">
            <div className="flex-shrink-0 h-10 w-10 bg-gradient-to-br from-blue-500 to-blue-700 rounded-xl flex items-center justify-center text-white shadow-md">
              <Bot size={22} />
            </div>
            <div>
              <div className="flex items-center">
                <h1 className="text-lg font-semibold text-slate-800">Dues Assistant</h1>
                <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                  <span className="w-2 h-2 mr-1 bg-emerald-500 rounded-full"></span>
                  Online
                </span>
              </div>
              <div className="flex text-sm text-slate-500 items-center">
                <Clock size={12} className="mr-1" />
                <span>Ready to help</span>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <div className="relative">
              <button
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-slate-800 transition-colors"
                aria-label="Menu"
              >
                <MoreHorizontal size={20} />
              </button>

              {isMenuOpen && (
                <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-lg py-1 z-50 border border-slate-200">
                  <button
                    onClick={() => {
                      setShowSettings(!showSettings);
                      setIsMenuOpen(false);
                    }}
                    className="flex w-full items-center px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
                  >
                    <Settings size={16} className="mr-2" />
                    Settings
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Settings Panel */}
      {showSettings && (
        <div className="bg-white border-b border-slate-200 animate-fadeIn">
          <div className="px-4 py-3">
            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
              <div className="flex justify-between items-center mb-4">
                <h2 className="font-medium text-slate-800 flex items-center">
                  <Settings size={16} className="mr-2 text-blue-600" />
                  Assistant Settings
                </h2>
                <button
                  onClick={() => setShowSettings(false)}
                  className="p-1 hover:bg-slate-200 rounded-full text-slate-500"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="responseTone" className="block text-sm text-slate-700 mb-1">Response Tone</label>
                  <div className="relative">
                    <select
                      id="responseTone"
                      value={botSettings.responseTone}
                      onChange={(e) => setBotSettings({ ...botSettings, responseTone: e.target.value })}
                      className="block w-full pl-3 pr-10 py-2 text-sm border-slate-300 focus:ring-blue-500 focus:border-blue-500 rounded-lg appearance-none bg-white"
                    >
                      <option value="friendly">Friendly</option>
                      <option value="formal">Formal</option>
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-700">
                      <ChevronDown size={16} />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <label htmlFor="sendReminders" className="flex items-center text-sm text-slate-700">
                    <span>Send payment reminders</span>
                  </label>
                  <div className="relative inline-block w-12 align-middle select-none">
                    <input
                      type="checkbox"
                      id="sendReminders"
                      checked={botSettings.sendReminders}
                      onChange={() => setBotSettings({ ...botSettings, sendReminders: !botSettings.sendReminders })}
                      className="sr-only"
                    />
                    <div className={`block h-6 rounded-full transition ${botSettings.sendReminders ? 'bg-blue-600' : 'bg-slate-300'}`}>
                    </div>
                    <div className={`absolute left-1 top-1 bg-white h-4 w-4 rounded-full transition-transform ${botSettings.sendReminders ? 'translate-x-6' : 'translate-x-0'}`}>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Chat Area */}
      <div className="flex flex-1 overflow-hidden">
        {/* Chat Messages */}
        <div className="flex-1 flex flex-col bg-slate-50" ref={chatContainerRef}>
          <div className="flex-1 overflow-y-auto py-6 px-4">
            <div className="max-w-3xl mx-auto space-y-5">
              {/* Error Message */}
              {renderError()}

              {/* Welcome message */}
              <div className="bg-gradient-to-br from-blue-50 to-indigo-50 backdrop-blur-sm rounded-2xl p-5 border border-blue-100 shadow-sm mb-6">
                <div className="flex items-center mb-3">
                  <div className="h-8 w-8 bg-blue-100 rounded-lg flex items-center justify-center text-blue-600 mr-3">
                    <Sparkles size={18} />
                  </div>
                  <h2 className="text-base font-medium text-slate-800">Track your dues with simple commands</h2>
                </div>
                <p className="text-sm text-slate-600 mb-4 leading-relaxed">
                  I can help you manage clients, track dues, update payment statuses, and more. Just send me a message with what you'd like to do.
                </p>
                <div className="flex flex-wrap gap-2">
                  {quickReplies.map((reply, index) => (
                    <button
                      key={index}
                      onClick={() => handleQuickReply(reply)}
                      className="text-xs bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 px-3 py-2 rounded-lg border border-slate-200 hover:border-blue-200 transition-colors shadow-sm"
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              </div>

              {/* Message bubbles */}
              {messages.map(message => (
                <div
                  key={message.id}
                  className={`flex ${message.sender === 'user' ? 'justify-end' : 'justify-start'} animate-fadeIn`}
                >
                  <div
                    className={`max-w-xl rounded-2xl p-4 shadow-sm ${message.sender === 'user'
                      ? 'bg-gradient-to-r from-blue-600 to-blue-700 text-white'
                      : 'bg-white border border-slate-200 text-slate-800'
                      }`}
                  >
                    <div className="flex items-center justify-between mb-1.5 text-xs opacity-80">
                      <div className="flex items-center">
                        {message.sender === 'user' ? (
                          <div className="flex items-center">
                            <div className="h-5 w-5 rounded-full bg-blue-400 flex items-center justify-center mr-1">
                              <User size={12} />
                            </div>
                            <span>You</span>
                          </div>
                        ) : (
                          <div className="flex items-center">
                            <div className="h-5 w-5 rounded-full bg-slate-200 flex items-center justify-center mr-1">
                              <Bot size={12} className="text-blue-700" />
                            </div>
                            <span>Assistant</span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center overflow-hidden ">
                        <span>{formatTimestamp(message.timestamp)}</span>
                      </div>
                    </div>

                    {/* Message content */}
                    <div className="text-md whitespace-pre-wrap leading-relaxed markdown-content">
                      {message.sender === 'user' ? message.content : formatMessageContent(message.content)}
                    </div>
                  </div>
                </div>
              ))}

              {/* Typing indicator */}
              {isTyping && (
                <div className="flex justify-start animate-pulse">
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 max-w-xs shadow-sm">
                    <div className="flex space-x-2">
                      <span className="w-2 h-2 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: "0ms" }}></span>
                      <span className="w-2 h-2 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: "150ms" }}></span>
                      <span className="w-2 h-2 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: "300ms" }}></span>
                    </div>
                  </div>
                </div>
              )}

              {/* Selection options - render after all messages */}
              {selectionOptions && renderSelectionOptions()}

              <div ref={messageEndRef} />
            </div>
          </div>

          {/* Message Input */}
          <div className="bg-white border-t border-slate-200 p-4">
            <div className="max-w-3xl mx-auto">
              <form onSubmit={handleSend} className="relative">
                {renderInputField()}
                {inputType !== 'selection' && (
                  <button
                    type="submit"
                    className={`absolute right-1 top-1/2 transform -translate-y-1/2 ${newMessage.trim() ? 'bg-gradient-to-r from-blue-600 to-blue-700' : 'bg-slate-300'} text-white p-3 rounded-full transition-all duration-200 shadow-md hover:shadow-lg ${newMessage.trim() ? 'hover:from-blue-700 hover:to-blue-800' : ''}`}
                    disabled={!newMessage.trim()}
                  >
                    <Send size={15} />
                  </button>
                )}
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Chatbot;